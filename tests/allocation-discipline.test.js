// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {ProvingGround,NEUTRAL,MAX_TICKS,verifyReplay} from '../modules/proving-ground/index.js';
import {ReplayLog,REPLAY_CHUNK_TICKS} from '../modules/proving-ground/replay-log.js';
import {FrameSamples,frameDisplayKey} from '../modules/proving-ground/render.js';
import {summarizeSites,profileURLNormalizer} from '../scripts/profile-sites.mjs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';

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
  assert.deepEqual(tape.stats(),{ticks:515,cancellations:4,chunks:3,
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

test('descriptor capture records exactly what simulation consumes, without proxy reads',()=>{
  const w=new ProvingGround(),t=new ReplayLog(w);
  let reads=0;
  const command=new Proxy([...NEUTRAL],{get(a,k){if(k==='2'){reads++;return w.tick;}return a[k];}});
  assert.equal(t.step(command),true);
  assert.equal(reads,0);assert.equal(t.toEvents()[0][2],0);
  assert.deepEqual(verifyReplay(t.serialize()),w.snapshot());
  const direct=new ProvingGround();
  const changing=new Proxy([...NEUTRAL],{get(_a,k){throw Error('unexpected property read '+String(k));}});
  assert.equal(direct.step(changing),true);
  assert.deepEqual(direct.snapshot(),w.snapshot());
  const other=new ProvingGround(),otherTape=new ReplayLog(other);
  assert.equal(otherTape.step(changing),true);
  assert.deepEqual(otherTape.toEvents(),[NEUTRAL]);
  assert.deepEqual(verifyReplay(otherTape.serialize()),other.snapshot());
  const extra=[...NEUTRAL];extra[Symbol('extra')]=0;
  const sparse=[...NEUTRAL];delete sparse[4];
  for(const invalid of [extra,sparse,[...NEUTRAL,0]]){
    assert.throws(()=>otherTape.step(invalid),/invalid tick command/);
    assert.equal(otherTape.faulted,false);
  }
});
test('packed export preserves negative zero for every admitted field',()=>{
  const w=new ProvingGround(),t=new ReplayLog(w),command=NEUTRAL.map(()=>-0);
  assert.equal(t.step(command),true);
  assert.deepEqual(t.toEvents(),[command]);
  assert.doesNotThrow(()=>verifyReplay(t.serialize()));
});
test('RAF display keys skip equal one-decimal labels without changing rounding',()=>{
  assert.equal(frameDisplayKey(16),frameDisplayKey(16.01));
  assert.notEqual(frameDisplayKey(16),frameDisplayKey(16.06));
  for(let i=0;i<1000;i++){
    const ms=i/100;
    assert.equal(frameDisplayKey(ms).toFixed(1),ms.toFixed(1),String(ms));
  }
});

test('authoritative partial step permanently faults the recording, not invalid admission',()=>{
  const w=new ProvingGround(),t=new ReplayLog(w);
  assert.equal(t.step(),true);
  const before=w.tick;
  // Deterministic failure injection after authoritative mutation, before tick commit.
  w.combat.step=()=>{throw Error('injected combat failure');};
  const turn=[...NEUTRAL];turn[2]=Math.PI/6;
  assert.throws(()=>t.step(turn),/injected combat failure/);
  assert.equal(w.tick,before);assert.equal(t.ticks,before);
  assert.notEqual(w.player.yaw,0);assert.equal(t.faulted,true);
  for(const operation of [()=>t.serialize(),()=>t.toEvents(),()=>t.cancel(),()=>t.step()])
    assert.throws(operation,/faulted recording/);
});
test('ordinary three-turn reproduction either verifies or fails closed',()=>{
  const w=new ProvingGround(),t=new ReplayLog(w);
  const turn=[...NEUTRAL];turn[2]=Math.PI/6;
  assert.equal(t.step(turn),true);assert.equal(t.step(turn),true);
  try{assert.equal(t.step(turn),true);}catch(e){
    assert.match(e.message,/number out of bounds/);
    assert.equal(t.ticks,2);assert.equal(t.faulted,true);
    assert.throws(()=>t.serialize(),/faulted recording/);
    assert.throws(()=>t.cancel(),/faulted recording/);
    return;
  }
  assert.deepEqual(verifyReplay(t.serialize()),w.snapshot());
});
test('failed authoritative cancellation also faults the tape',()=>{
  const w=new ProvingGround(),t=new ReplayLog(w);
  t.step();w.combat.cancelTriggers=()=>{throw Error('injected cancellation failure');};
  assert.throws(()=>t.cancel(),/injected cancellation failure/);
  assert.equal(t.faulted,true);assert.throws(()=>t.serialize(),/faulted recording/);
});
test('player timer identity survives earlier-sorted observer and buffered fire',()=>{
  const w=new ProvingGround();
  w.combat.addActor({id:'observer',team:0,position:[7,0,6],health:100,armour:0});
  const fire=[...NEUTRAL];fire[7]=1;
  w.step(fire);
  assert.equal(w.state.weapons[0].actor,'observer');
  assert.equal(w.timer().ammo,7);
  assert.equal(w.state.weapons.find(row=>row.actor==='observer').timers[0].ammo,8);
  for(let i=0;i<9;i++)w.step();
  w.step(fire);
  for(let i=0;i<8;i++)w.step();
  assert.equal(w.shots,2);assert.equal(w.timer().ammo,6);
});
test('profile sites aggregate duplicate displayed locations before top-25 ranking',()=>{
  const node=(name,bytes,children=[],url='',lineNumber=-1)=>({selfSize:bytes,callFrame:{functionName:name,url,lineNumber},children});
  const root=node('root',0,[
    node('callerA',0,[node('hasOwn',28752)]),
    node('callerB',0,[node('hasOwn',21544)]),
    node('callerC',0,[node('hasOwn',7552)]),
    ...Array.from({length:26},(_,i)=>node('other'+i,30000))
  ]);
  const result=summarizeSites(root);
  assert.equal(result.sampledBytes,57848+26*30000);
  assert.equal(result.topSites.length,25);
  assert.deepEqual(result.topSites[0],{function:'hasOwn',url:'',line:0,sampledBytes:57848});
  assert.equal(result.topSites.filter(site=>site.function==='hasOwn').length,1);
});

test('reported own keys are checked before descriptor omissions, with a single enumeration',()=>{
  const w=new ProvingGround(),t=new ReplayLog(w),before=w.snapshot(),stats=t.stats();
  for(const step of [c=>w.step(c),c=>t.step(c)]){
    for(const extra of ['extra',Symbol('extra')]){
      let enumerations=0;
      const c=new Proxy([...NEUTRAL],{
        ownKeys(a){enumerations++;return [...Reflect.ownKeys(a),extra];},
        get(){throw Error('unexpected property read');}
      });
      assert.throws(()=>step(c),/invalid tick command/);
      assert.equal(enumerations,1);
      assert.deepEqual(w.snapshot(),before);assert.deepEqual(t.stats(),stats);
      assert.equal(t.faulted,false);
    }
  }
  let keys=0,descriptors=0;
  const valid=new Proxy([...NEUTRAL],{
    ownKeys(a){keys++;return Reflect.ownKeys(a).reverse();},
    getOwnPropertyDescriptor(a,k){descriptors++;return Reflect.getOwnPropertyDescriptor(a,k);},
    get(){throw Error('unexpected property read');}
  });
  assert.equal(t.step(valid),true);
  assert.equal(keys,1);assert.equal(descriptors,11);
  assert.deepEqual(verifyReplay(t.serialize()),w.snapshot());
});
test('profile URLs distinguish encoded baseline directory from containing candidate',()=>{
  const root=resolve('candidate # research'),baseline=join(root,'Profile Runs %','fpsjs-gc-baseline-123');
  const normalize=profileURLNormalizer(baseline,root);
  const uri=path=>pathToFileURL(path).href;
  assert.equal(normalize(uri(join(baseline,'modules','proving-ground','index.js'))),'file://<baseline>/modules/proving-ground/index.js');
  assert.equal(normalize(uri(join(root,'modules','proving-ground','index.js'))),'file://<candidate>/modules/proving-ground/index.js');
  assert.equal(normalize(uri(join(baseline+'4','index.js'))),'file://<candidate>/Profile%20Runs%20%25/fpsjs-gc-baseline-1234/index.js');
  const unrelated=uri(join(root+'-other','index.js'));
  assert.equal(normalize(unrelated),unrelated);
  assert.equal(normalize('node:internal/test'),'node:internal/test');
  assert.equal(normalize(''),'');
});
