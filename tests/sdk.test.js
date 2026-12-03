// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {SCENE_FORMAT,LIMITS,admitScene,readScene,compileScene,gaussian,readSplat,writeSplat,SPLAT_LIMIT,
  OrbitCamera,signalStation,SignalMission,verifyRun,MAX_TICKS} from '../modules/sdk/index.js';
import {FoundryDocument} from '../foundry/document.js';
import {fromBoomerArena} from '../modules/interop/boomer.js';
import {fromAfterSector} from '../modules/interop/after-zero.js';

const g=()=>gaussian([1,1,-2],[.2,.3,.4],[0,1,0,1],[1,.5,0,.75]);
const block=(center=[0,.9,0],size=[1,1.8,1])=>({center,size,material:'clay'});
function scene(boxes=[],splats=[]){
  return {format:SCENE_FORMAT,name:'Test room',grid:{origin:[-5,-5],size:[10,10],cell:1},spawn:[-3,3],yaw:0,relays:[[2,2]],exit:[0,-3],
    materials:[{id:'clay',rgb:[.2,.3,.5]}],assets:[{id:'room',boxes,splats}],instances:[{id:'first',asset:'room',at:[0,0,0],turn:0,scale:1}]};
}
test('independently encoded 32-byte little-endian WXYZ record and quantized round trip',()=>{
  const bytes=new ArrayBuffer(32),v=new DataView(bytes);
  [1,-2,3,.1,.2,.3].forEach((x,i)=>v.setFloat32(i*4,x,true));
  [255,128,0,200,218,128,218,128].forEach((x,i)=>v.setUint8(24+i,x));
  const [p]=readSplat(bytes);
  assert.deepEqual(p.center,[1,-2,3]);assert.deepEqual(p.rgba,[1,128/255,0,200/255]);
  assert.ok(Math.abs(p.rotation[1]-Math.SQRT1_2)<1e-12);assert.equal(p.rotation[0],0);
  const [q]=readSplat(writeSplat([p]));assert.deepEqual(q,p);assert.ok(Object.isFrozen(p.center));
});
test('cloud admission rejects invalid record, overflow, holes and getters',()=>{
  for(const n of [0,31,33,32*(SPLAT_LIMIT+1)])assert.throws(()=>readSplat(new ArrayBuffer(n)));
  const bytes=writeSplat([g()]);new DataView(bytes).setFloat32(12,NaN,true);assert.throws(()=>readSplat(bytes));
  const rotation=writeSplat([g()]);new Uint8Array(rotation).fill(128,28);assert.throws(()=>readSplat(rotation),/rotation/);
  let called=false;const getter=Object.defineProperty({},'center',{get(){called=true;}});
  assert.throws(()=>writeSplat([getter]));assert.equal(called,false);
  assert.throws(()=>writeSplat(Array(1)));assert.throws(()=>writeSplat([]));
});
test('scene admission detaches data, freezes nested records and preserves canonical round trips',()=>{
  const source=scene([block()],[g()]),accepted=admitScene(source),w=compileScene(accepted);
  source.assets[0].boxes[0].center[0]=99;
  assert.equal(w.boxes[0].center[0],0);assert.ok(Object.isFrozen(accepted.instances));
  assert.deepEqual(readScene(JSON.stringify(accepted)),accepted);assert.equal(compileScene(accepted),w);
  for(const edit of [s=>s.materials.push(s.materials[0]),s=>s.instances[0].asset='missing',s=>s.assets[0].boxes[0].material='other',
    s=>s.name='https://example.org/a',s=>s.grid.size=[65,10],s=>s.spawn=[8,8],s=>s.assets[0].url='net',s=>s.instances[0].at=[NaN,0,0]]){
    const bad=scene([block()]);edit(bad);assert.throws(()=>admitScene(bad));
  }
  const bad=scene();let called=false;Object.defineProperty(bad,'name',{get(){called=true;}});
  assert.throws(()=>admitScene(bad));assert.equal(called,false);
  assert.throws(()=>readScene(' '.repeat(LIMITS.bytes+1)),/budget/);
});
test('prototype and expanded world budgets apply before GPU allocation',()=>{
  const prototype=scene([],Array(SPLAT_LIMIT/2+1).fill(g()));
  prototype.instances.push({...prototype.instances[0],id:'second'});
  assert.throws(()=>compileScene(prototype),/instanced/);
  const tooFar=scene([block([511,0,0])]);tooFar.instances[0].at=[2,0,0];assert.throws(()=>compileScene(tooFar),/bounds/);
  const tooLarge=scene([],[gaussian([0,0,0],[50,1,1],[0,0,0,1],[1,1,1,1])]);tooLarge.instances[0].scale=2;assert.throws(()=>compileScene(tooLarge));
});
test('one quarter turn and scale carry boxes, covariance orientation and blocking footprint together',()=>{
  const s=scene([block([1,.5,0],[1,1,.5])],[gaussian([1,.5,0],[.5,.1,.2],[0,0,0,1],[1,1,1,1])]);
  Object.assign(s.instances[0],{at:[1,0,1],turn:1,scale:2});
  const {boxes:[b],splats:[p],floor}=compileScene(s);
  assert.deepEqual(b.center,[1,1,-1]);assert.deepEqual(p.center,b.center);assert.deepEqual(b.size,[1,2,2]);
  assert.deepEqual(p.scale,[1,.2,.4]);assert.ok(Math.abs(p.rotation[1]-Math.SQRT1_2)<1e-12);
  assert.equal(floor.clear([1,-1],[1,-1]),false);assert.ok(floor.clear([-2,-1],[-2,-1]));
  const detached=structuredClone(s);detached.assets[0].splats=[];
  assert.deepEqual(compileScene(detached).floor.route([-2,-1],[3,-1]),floor.route([-2,-1],[3,-1]));
});
test('navigation tests swept edges and standing height, including a thin wall between free cell centres',()=>{
  const s=scene([block([0,.9,0],[.03,1.8,10]),block([-3,2.5,0],[1,.2,1])]);
  const {floor}=compileScene(s);
  assert.ok(floor.clear([-.5,0],[-.5,0])&&floor.clear([.5,0],[.5,0]));
  assert.deepEqual(floor.route([-.5,0],[.5,0]),[]);assert.ok(floor.route([-3,3],[-3,-3]).length);
  let pos=[-1,0];for(let i=0;i<20;i++)pos=floor.move(pos,[.1,0]);
  assert.ok(pos[0]<-.314&&pos[0]>-.316);
  s.assets[0].boxes[0].size[2]=3;
  const passage=compileScene(s).floor,path=passage.route([-2,0],[2,0]);
  assert.ok(path.length>2);assert.ok(path.slice(1).every((p,i)=>passage.clear(path[i],p)));
});
test('Foundry rejects a bad replacement or transformed edit transactionally and undoes a shared material edit',()=>{
  const doc=new FoundryDocument(scene([block()])),before=doc.world;
  assert.throws(()=>doc.replace({}));assert.equal(doc.world,before);assert.equal(doc.canUndo,false);
  assert.throws(()=>doc.edit(s=>{s.instances[0].at[0]=512;}));assert.equal(doc.world,before);
  doc.edit(s=>{s.materials[0].rgb=[1,0,0];});assert.deepEqual(doc.world.boxes[0].color,[1,0,0]);
  assert.ok(doc.undo());assert.deepEqual(doc.scene,before.scene);assert.equal(doc.undo(),false);
});
test('complete the shipped mission through tick commands and verify its exact saved state',()=>{
  const mission=new SignalMission(signalStation());
  for(const target of [...mission.world.scene.relays,mission.world.scene.exit]){
    const waypoints=mission.world.floor.route(mission.state.position,target);assert.ok(waypoints.length);
    for(const point of waypoints.slice(1)){
      for(let step=0;step<500;step++){
        const {position,yaw}=mission.state,dx=point[0]-position[0],dz=point[1]-position[1];
        if(Math.hypot(dx,dz)<.09)break;
        const desired=Math.atan2(-dx,-dz),angle=Math.atan2(Math.sin(desired-yaw),Math.cos(desired-yaw));
        const turn=Math.max(-127,Math.min(127,Math.round(angle/.004)));
        mission.step([0,Math.abs(angle)<.25?1:0,turn,0,0]);
        assert.ok(step<499,'blocked on a route segment');
      }
    }
    mission.step([0,0,0,0,1]);
  }
  assert.equal(mission.phase,'extracted');assert.equal(mission.state.mask,7);
  assert.deepEqual(verifyRun(mission.save()),mission.state);assert.throws(()=>mission.step([0,0,0,0,0]),/ended/);
  const tape=JSON.parse(mission.save());tape.commands.push([0,0,0,0,0]);assert.throws(()=>verifyRun(JSON.stringify(tape)),/ended/);
});
test('rules reject malformed input before ticking and reject edited results, unsupported recordings and unreachable missions',()=>{
  const m=new SignalMission(scene()),before=m.state;
  let called=false;const bad=Object.defineProperty([0,0,0,0,0],0,{get(){called=true;}});
  for(const c of [[1],[0,0,128,0,0],[0,0,NaN,0,0],Array(5),bad])assert.throws(()=>m.step(c));
  assert.equal(called,false);assert.deepEqual(m.state,before);
  const c=[1,0,0,0,0];m.step(c);c[0]=-1;assert.deepEqual(verifyRun(m.save()),m.state);
  const tape=JSON.parse(m.save());tape.result.mask=7;assert.throws(()=>verifyRun(JSON.stringify(tape)),/differs/);
  tape.format='fpsjs.other';assert.throws(()=>verifyRun(JSON.stringify(tape)));
  assert.throws(()=>new SignalMission(scene([block([0,.5,0],[.1,1,10])])),/Unreachable/);
});
test('a five-minute Signal run reaches a deterministic terminal tick',()=>{
  const m=new SignalMission(scene()),idle=[0,0,0,0,0];
  for(let i=0;i<MAX_TICKS;i++)m.step(idle);
  assert.equal(m.phase,'timeout');assert.deepEqual(verifyRun(m.save()),m.state);
});
test('Boomer compiled projection preserves metre boxes and palette ownership',()=>{
  const host={pack:{settings:{size:24,title:'Workshop'},spawns:{player:[1,0,3]},solids:[
    {center:[0,.5,0],size:[2,1,2],color:[.1,.2,.3],material:'wood'},
    {center:[1,.125,3],size:[1,.25,1],color:[.1,.2,.3],material:'stone'}]}};
  const world=compileScene(fromBoomerArena(host));assert.deepEqual(world.scene.spawn,[1,3]);assert.equal(world.scene.materials.length,2);
  assert.deepEqual(world.boxes[1].min,[.5,0,2.5]);host.pack.solids[0].color[0]=1;assert.equal(world.boxes[0].color[0],.1);
  host.pack.spawns.player[1]=2;assert.throws(()=>fromBoomerArena(host),/ground-level/);
});
test('AFTER sector uses three-metre tile centres, inverted yaw, walkable coolant and original wall heights',()=>{
  const tiles=Array.from({length:10},(_,z)=>Array.from({length:12},(_,x)=>Number(z===0||z===9||x===0||x===11)));
  tiles[3][3]=tiles[3][4]=2;tiles[5][4]=4;tiles[6][4]=3;
  const map={version:1,name:'Test sector',palette:1,tiles,spawn:{x:1,z:1,yaw:Math.PI/2},terminals:[{x:5,z:5}],exit:{x:7,z:8}};
  const w=compileScene(fromAfterSector(map));assert.deepEqual(w.scene.grid,{origin:[-1.5,-1.5],size:[12,10],cell:3});
  assert.deepEqual(w.scene.relays,[[15,15]]);assert.equal(w.scene.yaw,-Math.PI/2);
  const cover=w.boxes.find(b=>b.material==='cover');assert.deepEqual(cover.center,[10.5,.675,9]);assert.deepEqual(cover.size,[6,1.35,3]);
  assert.ok(w.floor.clear([12,15],[12,15]));assert.equal(w.floor.clear([12,18],[12,18]),false);
  tiles[0][2]=0;assert.throws(()=>fromAfterSector(map),/boundary/);
});

test('reattaching the orbit camera replaces its listeners and stale cleanup leaves the current binding intact',()=>{
  const camera=new OrbitCamera(),a=new EventTarget(),b=new EventTarget(),event=new Event('keydown',{cancelable:true});
  Object.defineProperty(event,'key',{value:'ArrowRight'});
  let old=0,current=0;
  const dropOld=camera.attach(a,()=>old++);a.dispatchEvent(event);assert.equal(old,1);
  const dropCurrent=camera.attach(a,()=>current++);dropOld();
  const before=camera.yaw;a.dispatchEvent(event);assert.equal(old,1);assert.equal(current,1);
  assert.ok(Math.abs(camera.yaw-before-.12)<1e-12);
  camera.attach(b,()=>current++);dropCurrent();a.dispatchEvent(event);assert.equal(current,1);
  b.dispatchEvent(event);assert.equal(current,2);
  camera.detach();camera.detach();b.dispatchEvent(event);assert.equal(current,2);
});
