// SPDX-License-Identifier: Apache-2.0
import {admitScene,SCENE_FORMAT} from '../hybrid/scene.js';

// Original FPSJS finishes. Tile geometry and the yaw convention come from
// the host map interface. All material data is local to the resulting scene.
const FINISHES=[[.40,.31,.27],[.24,.40,.46],[.40,.31,.47],[.33,.43,.28]];
export function fromAfterSector(map){
  const rows=map?.tiles,h=rows?.length,w=rows?.[0]?.length;
  if(map?.version!==1||!Array.isArray(rows)||!Number.isInteger(w)||w<10||w>40||h<10||h>40||
     !Number.isInteger(map.palette)||map.palette<0||map.palette>=FINISHES.length)throw TypeError('Expected an AFTER//ZERO v1 sector');
  const boxes=[],finishes=['','wall','cover','glass','coolant'];
  for(let z=0;z<h;z++){
    const row=rows[z];
    if(!Array.isArray(row)||row.length!==w)throw RangeError('Sector rows must be rectangular');
    for(let x=0;x<w;){
      const tile=row[x];
      if(!Number.isInteger(tile)||tile<0||tile>4)throw TypeError('Unknown sector tile');
      let end=x+1;while(end<w&&row[end]===tile)end++;
      if((z===0||z===h-1||x===0||end===w)&&tile!==1)throw RangeError('Sector boundary must be solid');
      if(tile){
        const height=tile===2?1.35:tile===4?.012:4.5;
        const y=tile===4?-.008:height/2;
        boxes.push({center:[1.5*(x+end-1),y,3*z],size:[3*(end-x),height,3],material:finishes[tile]});
      }
      x=end;
    }
  }
  function point(p){
    if(!Number.isInteger(p?.x)||!Number.isInteger(p.z)||p.x<1||p.x>=w-1||p.z<1||p.z>=h-1||rows[p.z][p.x]!==0)
      throw RangeError('Sector landmark must be on clear floor');
    return [3*p.x,3*p.z];
  }
  if(!Array.isArray(map.terminals)||map.terminals.length>8||!Number.isFinite(map.spawn?.yaw))throw RangeError('Invalid sector landmarks or heading');
  const yaw=Math.atan2(-Math.sin(map.spawn.yaw),Math.cos(map.spawn.yaw));
  return admitScene({format:SCENE_FORMAT,name:map.name,grid:{origin:[-1.5,-1.5],size:[w,h],cell:3},
    spawn:point(map.spawn),yaw,relays:map.terminals.map(point),exit:point(map.exit),
    materials:[{id:'wall',rgb:FINISHES[map.palette]},{id:'cover',rgb:[.45,.48,.42]},{id:'glass',rgb:[.29,.62,.65]},{id:'coolant',rgb:[.91,.31,.09]}],
    assets:[{id:'sector',boxes,splats:[]}],instances:[{id:'sector',asset:'sector',at:[0,0,0],turn:0,scale:1}]});
}
