// SPDX-License-Identifier: Apache-2.0
import {quatMultiply} from '../../vendor/vanillajs/modules/math/index.js';
import {gaussian} from '../radiance/splats.js';
import {admitScene} from './scene.js';
import {createFloor} from './floor.js';

const compiled=new WeakMap();
function transform(p,{at,turn,scale}){
  const [x,y,z]=p,rx=[x,z,-x,-z][turn],rz=[z,-x,-z,x][turn];
  return [rx,y,rz].map((v,i)=>v*scale+at[i]);
}
export function compileScene(source){
  const scene=admitScene(source);
  if(compiled.has(scene))return compiled.get(scene);
  const palette=new Map(scene.materials.map(m=>[m.id,m.rgb]));
  const library=new Map(scene.assets.map(a=>[a.id,a])),boxes=[],splats=[];
  for(const i of scene.instances){
    const a=library.get(i.asset),angle=i.turn*Math.PI/4;
    const rotation=[0,Math.sin(angle),0,Math.cos(angle)];
    for(const b of a.boxes){
      const center=Object.freeze(transform(b.center,i));
      const size=Object.freeze((i.turn%2?[b.size[2],b.size[1],b.size[0]]:b.size).map(v=>v*i.scale));
      const min=Object.freeze(center.map((v,k)=>v-size[k]/2)),max=Object.freeze(center.map((v,k)=>v+size[k]/2));
      if(min.some(v=>v < -512)||max.some(v=>v>512))throw RangeError('transformed box outside world bounds');
      boxes.push(Object.freeze({instance:i.id,center,size,min,max,color:palette.get(b.material),material:b.material}));
    }
    for(const p of a.splats)splats.push(gaussian(transform(p.center,i),p.scale.map(v=>v*i.scale),quatMultiply(rotation,p.rotation),p.rgba));
  }
  const floor=createFloor(scene.grid,boxes);
  const world=Object.freeze({scene,boxes:Object.freeze(boxes),splats:Object.freeze(splats),floor});
  compiled.set(scene,world);return world;
}
