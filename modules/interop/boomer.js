// SPDX-License-Identifier: Apache-2.0
import {admitScene,SCENE_FORMAT} from '../hybrid/scene.js';
import {checkedVector} from '../radiance/splats.js';

// Accept readArena(text) or its small JSON projection. The host owns arena
// admission and stair expansion. Read only geometry, colour and player start.
export function fromBoomerArena(arena){
  const pack=arena?.pack,{settings,solids,spawns}=pack??{};
  const size=settings?.size;
  if(!Number.isInteger(size)||size<24||size>64||size%2||!Array.isArray(solids)||solids.length<1||solids.length>101)
    throw TypeError('Expected a compiled Boomer-Shooter arena');
  const player=checkedVector(spawns?.player,3,-64,64,'Boomer player start');
  if(player[1]!==0)throw RangeError('The floor-navigation adapter requires a ground-level player start');
  const materials=[],ids=new Map(),boxes=[];
  for(const solid of solids){
    const rgb=checkedVector(solid.color,3,0,1,'Boomer surface colour');
    if(typeof solid.material!=='string'||!['stone','wood'].includes(solid.material))throw TypeError('Unknown Boomer surface');
    const key=solid.material+' '+rgb.join(' ');
    if(!ids.has(key)){
      const id=solid.material+'-'+materials.length;ids.set(key,id);materials.push({id,rgb});
    }
    boxes.push({center:checkedVector(solid.center,3,-512,512,'Boomer centre'),
      size:checkedVector(solid.size,3,.001,1024,'Boomer dimensions'),material:ids.get(key)});
  }
  const spawn=[player[0],player[2]];
  return admitScene({format:SCENE_FORMAT,name:settings.title,grid:{origin:[-size/2,-size/2],size:[size,size],cell:1},
    spawn,yaw:0,relays:[],exit:spawn,materials,assets:[{id:'arena',boxes,splats:[]}],
    instances:[{id:'arena',asset:'arena',at:[0,0,0],turn:0,scale:1}]});
}
