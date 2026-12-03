// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {ProvingGround,NEUTRAL,SOLIDS,TARGETS,REPLAY_FORMAT,RELAY_REPLAY_FORMAT,verifyReplay} from '../modules/proving-ground/index.js';
import {ReplayLog} from '../modules/proving-ground/replay-log.js';
import {RelayEncounter,RELAY_LIMITS} from '../modules/intelligence/relay.js';
import {Footsteps} from '../modules/acoustic/footsteps.js';
import {ImpactEffects} from '../modules/fx/impacts.js';

test('relay drill consumes fixed ticks, navigates clear corridors and enforces its encounter budget',()=>{
  const world=new ProvingGround('relay'),tape=new ReplayLog(world),enc=world.encounter;
  const seen=new Set(),cmd=[...NEUTRAL];
  let previousActive=null,admitted=0,lastRelease=-Infinity,pulses=0,plans=0;
  let positions=TARGETS;
  for(let tick=0;tick<1800;tick++){
    cmd[7]=+(tick===10||tick===520||tick===800||tick===1200);
    tape.step(cmd);
    if(tick===87)tape.cancel();
    const responding=enc.agents.filter(a=>a.mode==='relay');
    assert.ok(responding.length<=RELAY_LIMITS.responders);
    assert.equal(enc.active,responding[0]?.pose.id??null);
    if(enc.active!==previousActive){
      if(enc.active){assert.ok(tick-lastRelease>=RELAY_LIMITS.cooldownTicks);admitted=tick;}
      else{assert.ok(tick-admitted<=RELAY_LIMITS.responseTicks);lastRelease=tick;}
      previousActive=enc.active;
    }
    if(enc.expanded){assert.equal(tick%RELAY_LIMITS.decisionInterval,0);plans++;}
    assert.ok(enc.expanded<=RELAY_LIMITS.maxExpanded);
    for(let i=0;i<enc.agents.length;i++){
      const {pose,mode,path}=enc.agents[i],p=pose.position;
      assert.ok(path.length<=RELAY_LIMITS.maxExpanded);
      assert.deepEqual(p,world.state.actors.find(a=>a.id===pose.id).position);
      assert.ok(p[0]===positions[i][0]||p[2]===positions[i][2],'diagonal corner cut');
      assert.ok(Math.hypot(p[0]-positions[i][0],p[2]-positions[i][2])<=1/16);
      assert.ok(!SOLIDS.some(({box:{min,max}})=>min[1]<1.8&&max[1]>0&&
        p[0]+.35>min[0]&&p[0]-.35<max[0]&&p[2]+.35>min[2]&&p[2]-.35<max[2]),'hull intersects solid');
      seen.add(mode);
    }
    positions=enc.poses.map(p=>p.position.slice());
    pulses+=world.events.filter(e=>e.type==='relay').length;
  }
  assert.deepEqual(seen,new Set(['patrol','relay','cooldown']));
  assert.ok(plans>0&&pulses>=2);assert.equal(enc.deliveries,pulses);
  const result=world.snapshot(),saved=JSON.parse(tape.serialize());
  assert.equal(saved.format,RELAY_REPLAY_FORMAT);
  assert.deepEqual(verifyReplay(JSON.stringify(saved)),result);
  saved.result.encounter.deliveries++;assert.throws(()=>verifyReplay(JSON.stringify(saved)),/mismatch/);
  saved.format=REPLAY_FORMAT;assert.throws(()=>verifyReplay(JSON.stringify(saved)),/mismatch/);
});

test('range and relay tapes are independent of presentation and validate their own rulesets',()=>{
  for(const drill of ['range','relay']){
    const a=new ProvingGround(drill),b=new ProvingGround(drill);
    const observing=new ReplayLog(a),silent=new ReplayLog(b),fx=new ImpactEffects(),feet=new Footsteps();
    const cmd=[...NEUTRAL];
    for(let i=0;i<300;i++){
      cmd[0]=i<70?1:0;cmd[7]=+(i%50===2);
      observing.step(cmd);silent.step(cmd);
      if(i===78){observing.cancel();silent.cancel();}
      fx.step(a.events,SOLIDS);feet.sample(a.player,SOLIDS);a.feel.presentation();
    }
    const tape=observing.serialize();assert.equal(tape,silent.serialize());
    assert.deepEqual(verifyReplay(tape),a.snapshot());
    assert.equal(Object.hasOwn(a.snapshot(),'encounter'),drill==='relay');
  }
});

test('a moving drone takes hits at its Combat3D pose and stops on elimination',()=>{
  const w=new ProvingGround('relay'),a=w.encounter.agents[0];
  for(let i=0;i<75;i++)w.step();
  assert.ok(Math.abs(a.pose.position[0]-TARGETS[0][0])>.5);
  function aimAndFire(){
    const [x,,z]=a.pose.position,c=[...NEUTRAL];
    c[2]=-Math.atan2(x-w.origin[0],w.origin[2]-z)-w.aim.yaw;c[7]=1;
    w.step(c);
    assert.ok(w.events.some(e=>e.type==='damage'&&e.target===a.pose.id));
  }
  aimAndFire();for(let i=0;i<20;i++)w.step();aimAndFire();
  assert.equal(w.remaining,2);assert.equal(a.mode,'offline');
  const stopped=a.pose.position.slice();
  for(let i=0;i<180;i++)w.step();
  assert.deepEqual(a.pose.position,stopped);
});

test('nearby player triggers a relay without firing and a blocked pad expires without teleporting',()=>{
  const barrier={box:{min:[-.5,0,-13.5],max:[.5,2,-12.5]}};
  const enc=new RelayEncounter([...SOLIDS,barrier],TARGETS);
  enc.step(0,[0,0,-8]);assert.equal(enc.active,'target-0');
  for(let tick=1;tick<=RELAY_LIMITS.responseTicks;tick++)enc.step(tick,[0,0,3]);
  assert.equal(enc.deliveries,0);assert.equal(enc.active,null);
  assert.equal(enc.agents[0].mode,'cooldown');assert.deepEqual(enc.poses[0].position,TARGETS[0]);
  assert.throws(()=>new RelayEncounter(SOLIDS,[[0,0,99],...TARGETS.slice(1)]),/spawn/);
});
