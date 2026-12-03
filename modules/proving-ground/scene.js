// SPDX-License-Identifier: Apache-2.0
import {BoxVertexStream} from '../../vendor/vanillajs/modules/render-packing/index.js';
import {WALKWAY} from '../acoustic/footsteps.js';
import {RANGE} from './courses.js';

const box = (surface, center, size, color) => ({surface, center, size, color});

export function arenaBoxes(course) {
  const arena=course.solids.map(({id,box:{min,max}},chart)=>{
    let surface='bulkhead', color=[.24,.36,.39];
    if (id==='floor' || id==='plateau') {surface='deck';color=[.25,.31,.32];}
    else if (id.startsWith('cover') || id.startsWith('pump')) {surface='crate';color=[.59,.33,.19];}
    else if (id.startsWith('terrace')) {surface='tread';color=[.49,.42,.34];}
    else if (id.startsWith('stair') || id==='step') {surface='tread';color=[.32,.40,.40];}
    else if (id.startsWith('rail')) {surface='paint';color=[.90,.62,.27];}
    return {...box(surface,min.map((v,i)=>(v+max[i])/2),max.map((v,i)=>v-min[i]),color),chart};
  });
  if (course===RANGE) {
    arena.push(box('deck',[(WALKWAY.left+WALKWAY.right)/2,.002,(WALKWAY.near+WALKWAY.far)/2],
      [WALKWAY.right-WALKWAY.left,.004,WALKWAY.near-WALKWAY.far],[.31,.42,.46]));
    for (let z=-22; z<=6; z+=4) {
      arena.push(box('signal',[-8.45,2.3,z],[.04,.13,2.8],[.16,.8,.73]));
      arena.push(box('signal',[8.45,2.3,z],[.04,.13,2.8],[.16,.8,.73]));
      arena.push(box('paint',[0,.012,z],[1.4,.015,.045],[.7,.51,.24]));
    }
    for (let x=-7; x<=7; x+=2) arena.push(box('paint',[x,3.9,-24.46],[.65,.12,.03],[.85,.59,.24]));
  } else {
    for (const {id,box:{min,max}} of course.solids) {
      if (!id.startsWith('terrace') && !id.startsWith('stair')) continue;
      const stair=id.startsWith('stair');
      arena.push(box('paint',[(min[0]+max[0])/2,max[1]+.003,stair ? min[2]+.065 : max[2]-.065],
        [max[0]-min[0]-.12,.006,.08],stair ? [.91,.62,.27] : [.3,.32,.32]));
    }
    for (let x=-8; x<=10; x+=2) arena.push(box('paint',[x,4.09,-14.99],[.85,.12,.04],[.91,.62,.27]));
  }
  return arena;
}

export function packBoxes(boxes) {
  const stream=new BoxVertexStream(boxes.length);
  for (const {center,size,color} of boxes) stream.append(center,size,color);
  return {boxes,vertices:stream.view()};
}

// The original material lab also exposes its three box reference targets.
export function rangeBoxes() {
  return [arenaBoxes(RANGE), ...RANGE.targets.map(([x,y,z])=>[
    box('target',[x,y+.7,z],[.7,1.4,.7],[.55,.23,.09]),
    box('enamel',[x,y+1.6,z],[.48,.4,.48],[.9,.57,.18]),
    box('signal',[x,y+1.1,z+.356],[.39,.10,.012],[.12,.85,.78])
  ])];
}
export function rangeGeometry() { return rangeBoxes().map(packBoxes); }

export function visibleMesh(world,index) { return index===0 || world.state.actors[index].health>0; }
