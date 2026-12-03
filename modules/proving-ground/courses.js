// SPDX-License-Identifier: Apache-2.0
import {aabb} from '../../vendor/vanillajs/modules/collision/index.js';

function solid(id,min,max) {
  const box=aabb(min,max);
  Object.freeze(box.min);
  Object.freeze(box.max);
  return Object.freeze({id,box:Object.freeze(box),material:'stone'});
}

function course(id,label,replayFormat,spawn,targets,solids) {
  return Object.freeze({id,label,replayFormat,spawn:Object.freeze(spawn),
    targets:Object.freeze(targets.map(Object.freeze)),solids:Object.freeze(solids),
    boxes:Object.freeze(solids.map(s=>s.box))});
}

export const RANGE=course('range','Proving Ground','fpsjs.proving-ground.v1',[0,0,3],
  [[0,0,-9],[-4,0,-15],[4,0,-19]],[
    solid('floor',[-9,-1,-25],[9,0,8]),solid('north',[-9,0,-25],[9,6,-24.5]),
    solid('west',[-9,0,-25],[-8.5,5,8]),solid('east',[8.5,0,-25],[9,5,8]),
    solid('south',[-9,0,7.5],[9,5,8]),solid('cover-west',[-5,0,-5],[-2.4,1.25,-3]),
    solid('cover-east',[2.4,0,-8],[5,1.25,-6]),solid('step',[-7,0,1],[-5,.25,3]),
    solid('overhang',[5,1.3,0],[8,1.65,4])
  ]);

const basinSolids=[
  solid('floor',[-14,-1,-28],[14,0,9]),
  solid('west',[-14,0,-28],[-13.5,4.5,9]),solid('east',[13.5,0,-28],[14,4.5,9]),
  solid('north',[-14,0,-28],[14,5,-27.5]),solid('south',[-14,0,8.5],[14,3.2,9]),
  solid('plateau',[-13.5,0,-27.5],[13.5,1.5,-9.5]),
  solid('viaduct',[-9,3.94,-18],[11,4.25,-15]),
  solid('pier-west',[-8.8,1.5,-17.7],[-8.1,3.94,-15.3]),
  solid('pier-east',[7,1.5,-17.7],[7.7,3.94,-15.3]),
  solid('pump-west',[-11,0,-1],[-7.4,2.1,2]),
  solid('pump-east',[4.5,0,-4.5],[6.8,1.5,-2.8]),
  solid('span-west',[-8.8,1.5,-24.8],[-8.2,5.0,-23.2]),
  solid('canopy',[-9,5,-25.1],[-2.5,5.3,-23]),
  solid('rail-west',[-9,4.25,-17.95],[-1.5,4.74,-17.79]),
  solid('rail-front',[1.8,4.25,-15.19],[8,4.65,-15.03]),
  solid('relay-hall',[-4.8,1.5,-26],[-2.6,5.5,-22])
];
// Six strata, followed by a level shelf. An eastern stair rises from the
// shelf to the viaduct. Each visible tread is also a Character/Combat3D box.
for (let i=0; i<6; i++) {
  const front=-2-1.25*i;
  basinSolids.push(solid('terrace-'+i,[-13.5,0,front-1.25],[13.5,(i+1)*.25,front]));
}
for (let i=0; i<11; i++) {
  const back=-18-(11-i)*.70;
  basinSolids.push(solid('stair-'+i,[8,1.5,back],[11,1.5+(i+1)*.25,back+.70]));
}
// Preserve the original collision rules for previously recorded Basin tapes.
export const BASIN_V1=course('relay-basin-v1','Relay Basin','fpsjs.relay-basin.v1',[0,0,5],
  [[0,.5,-4],[-6,1.5,-12.5],[6,4.25,-16.5]],basinSolids);

// Above the highest roof (5.5 m), including jump and step clearance.
const perimeter=new Set(['north','south','east','west']);
export const BASIN=course('relay-basin','Relay Basin','fpsjs.relay-basin.v2',BASIN_V1.spawn,
  BASIN_V1.targets.map(p=>[...p]),basinSolids.map(s=>perimeter.has(s.id)
    ? solid(s.id,s.box.min,[s.box.max[0],7.5,s.box.max[2]]) : s));

export function courseById(id) {
  if (id===RANGE.id) return RANGE;
  if (id===BASIN_V1.id) return BASIN_V1;
  if (id===BASIN.id) return BASIN;
  throw new RangeError('unknown course');
}
