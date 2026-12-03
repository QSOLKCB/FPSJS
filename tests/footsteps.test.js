// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {footMaterial,Footsteps} from '../modules/acoustic/footsteps.js';
import {SOLIDS} from '../modules/proving-ground/index.js';

test('surface finishes follow the walkway and actual supporting ledges',()=>{
  assert.equal(footMaterial([0,0,3],SOLIDS),'steel');
  assert.equal(footMaterial([1.21,0,3],SOLIDS),'stone');
  assert.equal(footMaterial([-5.9,.25,2],SOLIDS),'timber');
  assert.equal(footMaterial([-4,1.25,-4],SOLIDS),'timber');
  assert.equal(footMaterial([-4,0,-4],SOLIDS),'stone');
});
test('steps use travelled grounded metres, exclude pauses, flight and new spawns',()=>{
  const f=new Footsteps(),player={position:[0,0,3],grounded:true,halfExtents:[.35,.9,.35]};
  assert.equal(f.sample(player,SOLIDS),null);
  for(let i=0;i<3;i++){player.position[2]-=.4;assert.equal(f.sample(player,SOLIDS),null);}
  player.position[2]-=.4;assert.equal(f.sample(player,SOLIDS),'steel');
  for(let i=0;i<120;i++)assert.equal(f.sample(player,SOLIDS),null);
  player.grounded=false;
  for(let i=0;i<20;i++){player.position[0]+=.2;assert.equal(f.sample(player,SOLIDS),null);}
  player.grounded=true;assert.equal(f.sample(player,SOLIDS),null);
  player.position[0]+=4;assert.equal(f.sample(player,SOLIDS),null);
  f.reset();assert.equal(f.sample(player,SOLIDS),null);
});
