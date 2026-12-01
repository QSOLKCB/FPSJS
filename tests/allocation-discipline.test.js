// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {ProvingGround,NEUTRAL,MAX_TICKS,verifyReplay} from '../modules/proving-ground/index.js';
import {ReplayLog,REPLAY_CHUNK_TICKS} from '../modules/proving-ground/replay-log.js';
import {FrameSamples} from '../modules/proving-ground/render.js';

test('packed tape preserves exact commands, cancellations, owned exports and replay',()=>{
  const world=new ProvingGround(),tape=new ReplayLog(world),expected=[];
  const cmd=[...NEUTRAL];
  tape.cancel();tape.cancel();expected.push(null);
  for(let i=0;i<REPLAY_CHUNK_TICKS*2+3;i++){
    cmd[0]=i%3-1;cmd[1]=i%2?-1:0;
    cmd[2]=i%2?Math.PI/97:-Math.PI/83;cmd[3]=i%2?.00000000000000013:-.00000000000000017;
    cmd[4]=+(i%53===0);cmd[5]=+(i%29<3);cmd[6]=+(i%7===0);
    cmd[7]=+(i%71===0);cmd[8]=+(i%131===0);cmd[9]=+(i%13<4);
    assert.equal(tape.step(cmd),true);expected.push(cmd.slice());
    if(i===255||i===511){tape.cancel();tape.cancel();expected.push(null);}
  }
  tape.cancel();expected.push(null);
  assert.deepEqual(tape.toEvents(),expected);
  assert.deepEqual(verifyReplay(tape.serialize()),world.snapshot());
  const copy=tape.toEvents();copy[1][2]=999;copy.pop();
  assert.deepEqual(tape.toEvents(),expected);
  assert.deepEqual(tape.stats(),{ticks:515,cancellations:4,chunks:3,retainedCommandArrays:0,
    typedBytes:MAX_TICKS+1+3*REPLAY_CHUNK_TICKS*24});
});
test('invalid commands do not commit storage or state; default neutral works',()=>{
  const world=new ProvingGround(),tape=new ReplayLog(world),before=world.snapshot(),stats=tape.stats();
  const bad=[...NEUTRAL];Object.defineProperty(bad,2,{get(){throw Error('getter invoked');}});
  assert.throws(()=>tape.step(bad),/invalid tick command/);
  assert.deepEqual(tape.stats(),stats);assert.deepEqual(world.snapshot(),before);
  assert.equal(tape.step(),true);assert.deepEqual(tape.toEvents(),[NEUTRAL]);
  const timer=world.timer();timer.ammo=0;assert.notEqual(world.timer().ammo,0);
  world.step();assert.throws(()=>tape.serialize(),/outside its tape/);
});
test('completed world records no additional ticks; cancellations remain valid',()=>{
  const w=new ProvingGround(),t=new ReplayLog(w);
  for(let i=0;i<2;i++)t.step();
  for(const x of [0,Math.atan2(4,18),-Math.atan2(4,22)]){
    const c=[...NEUTRAL];c[2]=x-w.aim.yaw;t.step(c);
    for(let j=0;j<2;j++){const fire=[...NEUTRAL];fire[7]=1;t.step(fire);for(let k=0;k<20;k++)t.step();}
  }
  assert.equal(w.remaining,0);const n=t.ticks;
  assert.equal(t.step(),false);assert.equal(t.ticks,n);
  t.cancel();assert.deepEqual(verifyReplay(t.serialize()),w.snapshot());
});
test('frame quantiles preserve live ring and match independent reference through wrap and clear',()=>{
  const samples=new FrameSamples(7),oracle=[];
  const scratch=samples.scratch;
  for(let i=0;i<40;i++){
    const value=(i*31)%19+.125;samples.add(value);oracle.push(value);if(oracle.length>7)oracle.shift();
    const before=samples.data.slice(),sorted=[...oracle].sort((a,b)=>a-b);
    assert.equal(samples.p95(),sorted[Math.ceil(.95*sorted.length)-1]);
    assert.deepEqual(samples.data,before);assert.equal(samples.scratch,scratch);
  }
  samples.clear();assert.equal(samples.p95(),0);
  samples.add(1);assert.equal(samples.p95(),1);assert.equal(samples.scratch,scratch);
});
