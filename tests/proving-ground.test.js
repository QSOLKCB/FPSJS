// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {ProvingGround,NEUTRAL,PIN,REPLAY_FORMAT,verifyReplay,validateCommand} from '../modules/proving-ground/index.js';
import {FrameSamples} from '../modules/proving-ground/render.js';
import {GroundClock} from '../modules/proving-ground/clock.js';
const cmd=(fields={})=>Object.assign([...NEUTRAL],fields);
const run=(world,n,c=NEUTRAL)=>{for(let i=0;i<n;i++)world.step(c);};
test('real Combat3D target hits, finite magazine and reload',()=>{
  const w=new ProvingGround();run(w,2);w.step(cmd({7:1}));
  assert.equal(w.shots,1);assert.equal(w.hits,1);assert.equal(w.timer().ammo,7);
  assert.ok(w.state.actors.find(a=>a.id==='target-0').health<100);
  run(w,20);w.step(cmd({8:1}));run(w,65);
  assert.equal(w.timer().ammo,8);assert.equal(w.timer().reserve,47);
});
test('movement, static wall and crouch/jump',()=>{
  const w=new ProvingGround();run(w,3);run(w,60,cmd({1:-1}));run(w,150,cmd({0:1}));
  assert.ok(w.player.position[0]>5&&w.player.position[0]<=8.151);
  w.step(cmd({5:1}));assert.ok(w.player.crouched);
  w.step();assert.equal(w.player.crouched,false);
  w.step(cmd({4:1}));assert.ok(w.player.position[1]>0);
});
test('replay includes cancellation, same-runtime exact state and tamper rejection',()=>{
  const w=new ProvingGround(),events=[];
  function tick(c){w.step(c);events.push(c);}
  for(let i=0;i<100;i++)tick(cmd(i===4?{7:1}:i<3?{}:{0:i<45?1:0,9:i>70?1:0}));
  w.cancel();events.push(null);for(let i=0;i<20;i++)tick(cmd({1:-1}));
  const result=w.snapshot(),tape={format:REPLAY_FORMAT,pin:PIN,events,result};
  assert.deepEqual(verifyReplay(JSON.stringify(tape)),result);
  assert.deepEqual(verifyReplay(JSON.stringify(tape)),result);
  tape.result.shots++;assert.throws(()=>verifyReplay(JSON.stringify(tape)),/mismatch/);
  tape.pin='wrong';assert.throws(()=>verifyReplay(JSON.stringify(tape)),/header/);
});
test('input admission rejects accessor, holes and nonfinite values before mutation',()=>{
  const w=new ProvingGround(),before=w.snapshot(),bad=cmd();
  Object.defineProperty(bad,0,{get(){throw Error('getter invoked');}});
  assert.throws(()=>w.step(bad),/invalid tick/);
  assert.throws(()=>validateCommand(Array(10)),/invalid tick/);
  assert.throws(()=>w.step(cmd({2:Infinity})),/invalid tick/);
  assert.deepEqual(w.snapshot(),before);
});
test('frame metrics are bounded and presentation reads do not change gameplay',()=>{
  const s=new FrameSamples(3),w=new ProvingGround(),before=w.snapshot();
  for(let i=1;i<=5;i++)s.add(i);
  assert.equal(s.count,3);assert.equal(s.p95(),5);
  for(let i=0;i<1000;i++){w.feel.presentation();w.feel.aim();s.add(i);}
  assert.deepEqual(w.snapshot(),before);s.clear();assert.equal(s.p95(),0);
});
test('fixed clock freezes ticks while paused and drops bounded catch-up debt',()=>{
  const c=new GroundClock();let ticks=0;
  c.advance(1,()=>ticks++);assert.equal(ticks,5);
  c.setPaused(true);c.advance(1,()=>ticks++);assert.equal(ticks,5);
});
test('clear all targets using real canonical aim and finite shots',()=>{
  const w=new ProvingGround();run(w,2);
  for(const x of [0,Math.atan2(4,18),-Math.atan2(4,22)]){
    w.step(cmd({2:x-w.aim.yaw}));
    for(let i=0;i<2;i++){w.step(cmd({7:1}));run(w,20);}
  }
  assert.equal(w.remaining,0);assert.equal(w.shots,6);assert.equal(w.hits,6);
  assert.equal(w.step(),false);
});

test('replay ignores nested object member ordering, but not array order or extra keys',()=>{
  const w=new ProvingGround();w.step();
  const reverse=value=>Array.isArray(value)?value.map(reverse):value&&typeof value==='object'?
    Object.fromEntries(Object.entries(value).reverse().map(([k,v])=>[k,reverse(v)])):value;
  const tape={format:REPLAY_FORMAT,pin:PIN,events:[NEUTRAL],result:w.snapshot()};
  assert.deepEqual(verifyReplay(JSON.stringify(reverse(tape))),w.snapshot());
  tape.result.combat.actors.reverse();
  assert.throws(()=>verifyReplay(JSON.stringify(tape)),/mismatch/);
  tape.result=w.snapshot();tape.result.extra=0;
  assert.throws(()=>verifyReplay(JSON.stringify(tape)),/mismatch/);
});
test('near-whole capped debt cannot be paid by a zero-duration frame',()=>{
  for(const elapsed of [.1,((1000/6+100)-1000/6)/1000,.1-1e-13]){
    const c=new GroundClock();let ticks=0;
    const result=c.advance(elapsed,()=>ticks++);
    assert.equal(ticks,5);assert.ok(Math.abs(result.dropped-1/60)<1e-12);
    assert.ok(result.alpha<1e-9);assert.equal(c.advance(0,()=>ticks++).steps,0);
    assert.equal(ticks,5);
  }
  const c=new GroundClock();let ticks=0;
  c.advance(.09,()=>ticks++);assert.equal(ticks,5);
  assert.equal(c.advance(0,()=>ticks++).steps,0);
  c.advance(.01,()=>ticks++);assert.equal(ticks,6);
});
