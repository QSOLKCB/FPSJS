// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {ImpactEffects,ImpactMeshes,FX_LIMITS} from '../modules/fx/impacts.js';
import {ProvingGround,SOLIDS,NEUTRAL} from '../modules/proving-ground/index.js';

test('confirmed hits create sparks, wall marks lie on the finite hit face',()=>{
  const world=new ProvingGround(),fx=new ImpactEffects();
  const command=[...NEUTRAL];command[7]=1;
  world.step(command);
  assert.ok(world.events.some(e=>e.type==='impact'&&e.part==='head'));
  fx.step(world.events,SOLIDS);
  assert.equal(fx.sparks.filter(s=>s.life>0).length,FX_LIMITS.sparksPerImpact);
  assert.equal(fx.decals.filter(d=>d.life>0).length,0);
  const hit={type:'impact',part:'wall',point:[-5,1.22,-4],shot:9};
  fx.step([hit],SOLIDS);
  const mark=fx.decals[0];
  assert.equal(mark.axis,0);assert.ok(mark.plane < -5);
  assert.equal(mark.u1,1.25);
  for(const s of fx.sparks.slice(6,12))assert.ok(s.x < -5);
  fx.step([{...hit,point:[-5,10,-4]}],SOLIDS);
  assert.equal(fx.decals.filter(d=>d.life>0).length,1);
});

test('pool storage survives saturation, ages by tick and resets without ghost draws',()=>{
  const fx=new ImpactEffects(),decal=fx.decals[0],spark=fx.sparks[0];
  const hit={type:'impact',part:'wall',point:[0,1,-24.5],shot:1};
  for(let i=0;i<1000;i++)fx.step([hit],SOLIDS);
  assert.equal(fx.decals[0],decal);assert.equal(fx.sparks[0],spark);
  const sizes=[],fake={gl:{getParameter:()=>0,isEnabled:()=>false,enable:()=>{},disable:()=>{},polygonOffset:()=>{}},mesh:()=>({}),update:(_,v)=>sizes.push(v.length),draw:()=>{}};
  const mesh=new ImpactMeshes(fake);mesh.draw(fx);
  assert.deepEqual(sizes,[FX_LIMITS.decals*36,FX_LIMITS.sparks*12]);
  for(let i=0;i<FX_LIMITS.decalTicks;i++)fx.step([],SOLIDS);
  mesh.draw(fx);assert.equal(sizes.length,2);
  fx.step([hit],SOLIDS);fx.reset();mesh.draw(fx);assert.equal(sizes.length,2);
});
