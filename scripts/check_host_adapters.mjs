// SPDX-License-Identifier: Apache-2.0
// Opt-in compatibility check against local, clean, explicitly pinned hosts.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fromBoomerArena} from '../modules/interop/boomer.js';
import {fromAfterSector} from '../modules/interop/after-zero.js';
import {compileScene} from '../modules/hybrid/world.js';

const [boomer,after]=process.argv.slice(2);
if(!boomer||!after)throw Error('Usage: node scripts/check_host_adapters.mjs BOOMER_CHECKOUT AFTER_ZERO_CHECKOUT');
const hosts=[[boomer,'a47610d01e36d999af5a7af6b0ed4cdfead66015'],[after,'406a45927b819f7383f71649d261de675552ca9c']];
for(const [cwd,sha] of hosts){
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  assert.equal(git('rev-parse','HEAD'),sha);
  assert.equal(git('status','--porcelain'),'','host checkout must be clean');
}
const entry=(dir,path)=>import(pathToFileURL(resolve(dir,path)));
const {readArena}=await entry(boomer,'src/sim/arena.js');
const arena=readArena(await readFile(resolve(boomer,'content/foundry.json'),'utf8'));
const converted=compileScene(fromBoomerArena(arena));
assert.deepEqual(converted.scene.spawn,[arena.starts[0][0],arena.starts[0][2]]);
assert.equal(converted.boxes.length,arena.pack.solids.length);
arena.pack.solids.forEach((solid,i)=>{
  assert.deepEqual(converted.boxes[i].min,solid.box.min);assert.deepEqual(converted.boxes[i].max,solid.box.max);
  assert.deepEqual(converted.boxes[i].color,solid.color);
});
const {CAMPAIGN,validateMap}=await entry(after,'public/src/maps.js'),{worldFor}=await entry(after,'public/src/game.js');
let tiles=0,landmarks=0;
for(const map of CAMPAIGN){
  assert.deepEqual(validateMap(map),[]);
  const world=compileScene(fromAfterSector(map)),host=worldFor(map);
  for(let z=0;z<map.tiles.length;z++)for(let x=0;x<map.tiles[z].length;x++){
    const point=[3*x,3*z],solid=host.solids.find(s=>s.x===point[0]&&s.z===point[1]);
    const cover=world.boxes.filter(b=>b.max[1]>0&&point[0]>b.min[0]&&point[0]<b.max[0]&&point[1]>b.min[2]&&point[1]<b.max[2]);
    assert.equal(cover.length,solid?1:0);
    if(solid){assert.equal(cover[0].max[1],solid.h);assert.equal(cover[0].min[1],0);}
    assert.equal(world.floor.clear(point,point),!solid);tiles++;
  }
  const pair=p=>[p.x*3,p.z*3];
  assert.deepEqual(world.scene.relays,map.terminals.map(pair));assert.deepEqual(world.scene.exit,pair(map.exit));
  assert.deepEqual(world.scene.spawn,pair(map.spawn));
  for(const target of [...world.scene.relays,world.scene.exit]){assert.ok(world.floor.route(world.scene.spawn,target).length);landmarks++;}
}
console.log(JSON.stringify({boomerHead:hosts[0][1],boomerBoxes:converted.boxes.length,afterHead:hosts[1][1],sectors:CAMPAIGN.length,tiles,reachableLandmarks:landmarks}));
