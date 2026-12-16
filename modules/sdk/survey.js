// SPDX-License-Identifier: Apache-2.0
import {compileScene} from '../hybrid/world.js';

// Eye-height line segment clipped against closed box slabs.
function firstBlocker(a,b,boxes){
  let best=Infinity,blocker=null;
  for(const box of boxes){
    if(box.min[1]>1.59||box.max[1]<1.59)continue;
    let near=0,far=1;
    for(const k of [0,1]){
      const axis=k*2,lo=box.min[axis],hi=box.max[axis],delta=b[k]-a[k];
      if(delta===0){
        if(a[k]<lo||a[k]>hi){near=Infinity;break;}
      }else{
        const u=(lo-a[k])/delta,v=(hi-a[k])/delta;
        near=Math.max(near,Math.min(u,v));far=Math.min(far,Math.max(u,v));
      }
    }
    if(near<=far&&near<best){best=near;blocker=box.instance;}
  }
  return blocker;
}
export function surveyScene(source){
  const {scene,floor,boxes}=compileScene(source);
  const points=[scene.spawn,...scene.relays,scene.exit];
  const labels=['spawn',...scene.relays.map((_,i)=>'relay-'+(i+1)),'exit'];
  const legs=points.slice(1).map((goal,i)=>{
    const start=points[i],path=floor.route(start,goal);
    const distance=path.length?path.slice(1).reduce((sum,p,k)=>
      sum+Math.hypot(p[0]-path[k][0],p[1]-path[k][1]),0):null;
    return {from:labels[i],to:labels[i+1],path,distance,blocker:firstBlocker(start,goal,boxes)};
  });
  const connected=legs.every(l=>l.distance!==null);
  return {connected,legs,distance:connected?legs.reduce((sum,l)=>sum+l.distance,0):null};
}
