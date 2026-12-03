// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {actorRegions3D} from '../vendor/vanillajs/modules/combat3d/index.js';
import {ProvingGround,NEUTRAL,verifyReplay} from '../modules/proving-ground/index.js';
import {ReplayLog} from '../modules/proving-ground/replay-log.js';
import {RANGE,BASIN} from '../modules/proving-ground/courses.js';
import {MeshAtlas,MeshPainter} from '../modules/proving-ground/mesh.js';
import {buildViewmodels,drawViewmodel} from '../modules/proving-ground/viewmodel.js';
import {ActorDisplay} from '../modules/proving-ground/actors.js';
import {arenaBoxes,packBoxes} from '../modules/proving-ground/scene.js';
import {BASIN_CHART_SIZE,MAP_SIZE,lightingVertices,decodeLightmap,lightProjection} from '../modules/lighting/index.js';
import {BASIN_LIGHTMAP} from '../modules/lighting/basin-lightmap.js';
import {RangeEnvironment} from '../modules/proving-ground/environment.js';

const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const cmd=fields=>Object.assign([...NEUTRAL],fields);
function advance(world,n,fields={}) {
  const c=cmd(fields);
  for (let i=0; i<n; i++) assert.ok(world.step(c));
}

// Use the real transform stack and retained draw ranges without a GL context.
class Capture extends MeshPainter {
  constructor() { super(null,null); this.camera(identity); this.calls=[]; }
  draw(part) { this.calls.push({part,m:[...this.frames[this.depth]]}); }
  at(part) { return this.calls.filter(c=>c.part===part).map(c=>c.m); }
}
test('articulated model follows confirmed shot, ADS and reload; repeated draws are pure',()=>{
  const atlas=new MeshAtlas(), rig=buildViewmodels(atlas), world=new ProvingGround();
  function pose(model='press') {
    const p=new Capture(), before=world.snapshot();
    drawViewmodel(p,rig,world,model,16/9);
    assert.equal(p.depth,0);
    assert.deepEqual(world.snapshot(),before);
    return p;
  }
  const idle=pose();
  for (const joint of ['palm','sleeve','thumb','knuckles']) assert.equal(idle.at(rig[joint]).length,2);
  assert.equal(pose('fork').at(rig.fork).length,1);
  assert.equal(idle.at(rig.discharge).length,0);
  world.step(cmd({8:1})); // full magazine: no accepted reload
  assert.equal(world.timer().reloadRemaining,0);
  world.step(cmd({7:1}));
  const firing=pose();
  assert.equal(firing.at(rig.discharge).length,1);
  assert.notDeepEqual(firing.at(rig.slide),idle.at(rig.slide));
  advance(world,10);
  assert.equal(pose().at(rig.discharge).length,0);
  world.step(cmd({8:1}));
  advance(world,29);
  assert.ok(world.timer().reloadRemaining>0);
  const loading=pose();
  assert.notDeepEqual(loading.at(rig.cell),idle.at(rig.cell));
  // The supporting wrist moves relative to the gripping wrist.
  const gripGap=p=>p.at(rig.palm)[1][13]-p.at(rig.palm)[0][13];
  assert.ok(Math.abs(gripGap(loading)-gripGap(idle))>.07);
  assert.deepEqual(loading.calls,pose().calls);
  world.step(cmd({7:1}));
  assert.equal(pose().at(rig.discharge).length,0);
  advance(world,45,{9:1});
  assert.equal(world.view.ads,1);
  assert.ok(Math.abs(pose().at(rig.press)[0][12])<.001);
  assert.equal(world.shots,1);
});

test('head and body cues correspond to actual Combat3D damage, retain across frames, and end on death',()=>{
  const world=new ProvingGround(), display=new ActorDisplay(new MeshAtlas());
  const target=()=>world.state.actors.find(a=>a.id==='target-0');
  function shown() {
    const p=new Capture();
    display.draw(p,world,true);
    assert.equal(p.depth,0);
    return p;
  }
  world.step(cmd({7:1}));
  advance(world,5);
  assert.deepEqual(world.impacts.get(target().id),{tick:1,part:'head'});
  assert.equal(shown().at(display.mesh.pulse).length,1);
  advance(world,14);
  assert.equal(shown().at(display.mesh.pulse).length,0);
  world.step(cmd({3:-.07,7:1}));
  assert.equal(world.hits,2);
  assert.equal(world.impacts.get(target().id).part,'body');
  const pulse=shown().at(display.mesh.pulse)[0];
  assert.ok(pulse[13]<actorRegions3D(target())[1].box.max[1]);
  advance(world,18);
  world.step(cmd({7:1}));
  assert.equal(target().health,0);
  assert.equal(shown().at(display.mesh.headWire).length,2);
  assert.equal(shown().at(display.mesh.bodyWire).length,2);
});

test('all animated actor vertices and debug bounds follow the upstream pose and region by ID',()=>{
  const atlas=new MeshAtlas(), display=new ActorDisplay(atlas), mesh=display.mesh;
  const actor={id:'target-2',position:[1,.5,-7],height:1.8,health:50};
  const cue={tick:0,part:'head'};
  const scene={state:{actors:[actor]},impacts:new Map([[actor.id,cue]]),tick:0};
  for (const [height,part] of [[1.8,'head'],[1.08,'body']]) {
    actor.height=height; actor.position[0]++;
    cue.part=part;
    const regions=actorRegions3D(actor);
    assert.deepEqual(display.regions(actor),regions);
    for (const tick of [0,5,10,24,56,95]) {
      const p=new Capture();
      scene.tick=tick;
      display.draw(p,scene,true);
      for (const call of p.calls) {
        const head=[mesh.helmet,mesh.optic,mesh.headWire].includes(call.part) ||
          (call.part===mesh.pulse && part==='head');
        const {min,max}=regions[head ? 0 : 1].box, m=call.m;
        for (let v=call.part.first; v<call.part.first+call.part.count; v++) {
          const off=v*6, data=atlas.vertices;
          for (let i=0; i<3; i++) {
            const n=m[i]*data[off]+m[i+4]*data[off+1]+m[i+8]*data[off+2]+m[i+12];
            assert.ok(n>=min[i]-1e-5 && n<=max[i]+1e-5);
          }
        }
      }
    }
  }
});

function boundary(vertices,part) {
  const edges=new Map();
  const key=v=>vertices.slice(v*6,v*6+3).map(Math.fround).join(',');
  for (let i=part.first; i<part.first+part.count; i+=3) for (let j=0; j<3; j++) {
    const edge=[key(i+j),key(i+(j+1)%3)].sort().join('/');
    edges.set(edge,(edges.get(edge)??0)+1);
  }
  return new Set([...edges].filter(([,count])=>count===1).map(([edge])=>edge));
}

test('retained ridge LOD reduces triangles, shares every border and switches with hysteresis',()=>{
  const atlas=new MeshAtlas(), env=new RangeEnvironment(atlas,BASIN), p=new Capture();
  const borders=env.patches.map(patch=>{
    const fine=boundary(atlas.vertices,patch.fine), coarse=boundary(atlas.vertices,patch.coarse);
    assert.equal(fine.size,32);
    assert.deepEqual(coarse,fine);
    return fine;
  });
  for (let i=0; i<borders.length; i++) {
    const next=borders[(i+1)%borders.length];
    assert.equal([...borders[i]].filter(edge=>next.has(edge)).length,8);
  }
  env.draw(p,BASIN.spawn,'fine');
  assert.deepEqual(env.stats,{fine:12,coarse:0,triangles:1536});
  env.draw(p,BASIN.spawn,'coarse');
  assert.deepEqual(env.stats,{fine:0,coarse:12,triangles:384});
  const patch=env.patches[0];
  for (const [distance,expected] of [[20,false],[15,false],[13,true],[17,true],[19,false]]) {
    env.draw(p,[patch.x,1,patch.z+distance]);
    assert.equal(patch.detailed,expected);
    assert.equal(p.calls.at(-12).part,expected ? patch.fine : patch.coarse);
  }
});

test('basin route climbs six terraces, passes under the viaduct, then takes the upper walkway',()=>{
  const w=new ProvingGround(BASIN.id), tape=new ReplayLog(w);
  advance(tape,3);
  advance(tape,120,{1:-1});
  assert.ok(w.player.grounded && Math.abs(w.player.position[1]-.75)<.001);
  advance(tape,268,{1:-1});
  assert.ok(w.player.position[2]<-26 && Math.abs(w.player.position[1]-1.5)<.001);
  advance(tape,116,{0:1});
  advance(tape,133,{1:1});
  assert.ok(w.player.grounded && Math.abs(w.player.position[1]-4.25)<.001);
  assert.ok(w.player.position[2]>-18 && w.player.position[2]<-15);
  advance(tape,42,{0:-1}); // transfer from stair landing to the central span
  assert.ok(w.player.position[0]<8 && Math.abs(w.player.position[1]-4.25)<.001);
  tape.cancel();
  const text=tape.serialize(), recording=JSON.parse(text);
  assert.equal(recording.format,BASIN.replayFormat);
  assert.deepEqual(verifyReplay(text),w.snapshot());
  recording.format=RANGE.replayFormat;
  assert.throws(()=>verifyReplay(JSON.stringify(recording)),/mismatch/);
  recording.format='unknown';
  assert.throws(()=>verifyReplay(JSON.stringify(recording)),/header/);
  assert.throws(()=>new ProvingGround('unknown'),/unknown course/);
});

test('Basin baked charts and the shadow volume cover its higher deck and structures',()=>{
  const structure=packBoxes(arenaBoxes(BASIN));
  const light=lightingVertices({...structure,chartSize:BASIN_CHART_SIZE});
  const charted=structure.boxes.filter(row=>row.chart!==undefined);
  const pixels=decodeLightmap(BASIN_LIGHTMAP), projection=lightProjection(32);
  assert.equal(charted.length,BASIN.solids.length);
  const charts=new Set();
  for (let b=0; b<charted.length; b++) for (let f=0; f<6; f++) {
    const offset=(b*36+f*6)*6;
    const [u,v,valid]=light.slice(offset+3,offset+6);
    assert.ok(u>0 && u<1 && v>0 && v<1 && valid===1);
    charts.add(Math.floor(u*MAP_SIZE/BASIN_CHART_SIZE)+','+Math.floor(v*MAP_SIZE/BASIN_CHART_SIZE));
    for (let row=0; row<3; row++) {
      const position=structure.vertices;
      const clip=projection[12+row]+projection[row]*position[offset]+projection[4+row]*position[offset+1]+projection[8+row]*position[offset+2];
      assert.ok(Math.abs(clip)<1);
    }
  }
  assert.equal(charts.size,6*charted.length);
  assert.ok(pixels.includes(0) && pixels.some(v=>v>150));
});

test('all three Basin actors can be cleared with confirmed shots from the spawn',()=>{
  const w=new ProvingGround(BASIN.id);
  w.step();
  for (const [x,y,z] of BASIN.targets) {
    const dx=x-w.origin[0], dz=z-w.origin[2];
    w.step(cmd({2:Math.atan2(-dx,-dz)-w.aim.yaw,
      3:Math.atan2(y+1.6-w.origin[1],Math.hypot(dx,dz))-w.aim.pitch}));
    for (let shot=0; shot<2; shot++) {
      w.step(cmd({7:1}));
      for (let t=0; t<18 && !w.complete; t++) w.step();
    }
  }
  assert.equal(w.remaining,0);
  assert.equal(w.shots,6);
  assert.equal(w.hits,6);
});

test('Basin viaduct sprint jump stays inside the drawn east wall and the tape verifies',()=>{
  function jump(world){
    const tape=new ReplayLog(world);
    for(const [n,fields] of [[3,{}],[388,{1:-1}],[116,{0:1}],[133,{1:1}],[14,{0:1,6:1}]]){
      advance(tape,n,fields);
    }
    assert.ok(Math.abs(world.player.position[1]-4.25)<.001);
    advance(tape,1,{0:1,4:1,6:1});advance(tape,31,{0:1,6:1});
    return tape;
  }
  const world=new ProvingGround(BASIN.id),tape=jump(world);
  const east=BASIN.solids.find(s=>s.id==='east').box;
  assert.ok(world.player.position[0]+world.player.halfExtents[0]<=east.min[0]+1e-5);
  advance(tape,300,{0:1,6:1});
  assert.equal(world.tick,986);assert.equal(tape.faulted,false);
  assert.deepEqual(verifyReplay(tape.serialize()),world.snapshot());
  const legacy=new ProvingGround('relay-basin-v1'),oldTape=jump(legacy);
  assert.ok(legacy.player.position[0]>east.max[0]);
  assert.deepEqual(verifyReplay(oldTape.serialize()),legacy.snapshot());
});
