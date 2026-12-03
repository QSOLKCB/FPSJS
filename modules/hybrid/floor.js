// SPDX-License-Identifier: Apache-2.0
import {moveAndSlideAABB} from '../../vendor/vanillajs/modules/collision/index.js';

const RADIUS=.30, HEIGHT=1.8, EXTENTS=[RADIUS,HEIGHT/2,RADIUS];
const finite=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);

// A swept footprint in the XZ plane. The broad phase, navigation edges and
// player movement use the same transformed solids and standing height.
function intersects(a,b,rect){
  let near=0,far=1;
  for(let k=0;k<2;k++){
    const d=b[k]-a[k];
    if(Math.abs(d)<1e-12){if(a[k]<rect[k]||a[k]>rect[k+2])return false;continue;}
    const t0=(rect[k]-a[k])/d,t1=(rect[k+2]-a[k])/d;
    near=Math.max(near,Math.min(t0,t1));far=Math.min(far,Math.max(t0,t1));
    if(near>far)return false;
  }
  return true;
}
export function createFloor(grid,boxes){
  const {origin,size:[w,h],cell}=grid;
  const lower=origin.map(v=>v+RADIUS),upper=origin.map((v,i)=>v+grid.size[i]*cell-RADIUS);
  const solids=boxes.filter(b=>b.max[1]>0&&b.min[1]<HEIGHT);
  const footprints=solids.map(b=>[b.min[0]-RADIUS,b.min[2]-RADIUS,b.max[0]+RADIUS,b.max[2]+RADIUS]);
  const inside=p=>finite(p)&&p.every((v,i)=>v>=lower[i]&&v<=upper[i]);
  const clear=(a,b)=>inside(a)&&inside(b)&&!footprints.some(r=>intersects(a,b,r));
  const centers=Array.from({length:w*h},(_,i)=>[origin[0]+(i%w+.5)*cell,origin[1]+(Math.floor(i/w)+.5)*cell]);
  const steps=[[-1,0],[1,0],[0,-1],[0,1]],edges=new Int8Array(w*h*4);
  function connectors(p){
    const x=Math.floor((p[0]-origin[0])/cell),z=Math.floor((p[1]-origin[1])/cell),ids=[];
    for(let j=Math.max(0,z-1);j<=Math.min(h-1,z+1);j++)for(let i=Math.max(0,x-1);i<=Math.min(w-1,x+1);i++){
      const k=j*w+i;if(clear(p,centers[k]))ids.push(k);
    }
    return ids;
  }
  function route(start,goal){
    if(!inside(start)||!inside(goal))return [];
    if(clear(start,goal))return [[...start],[...goal]];
    const goals=new Set(connectors(goal)),seeds=connectors(start);
    if(!goals.size||!seeds.length)return [];
    const previous=new Int32Array(w*h).fill(-2),queue=new Int32Array(w*h);
    let head=0,tail=0;
    for(const i of seeds){previous[i]=-1;queue[tail++]=i;}
    while(head<tail){
      const i=queue[head++];
      if(goals.has(i)){
        const result=[[...goal]];
        for(let k=i;k!==-1;k=previous[k])result.push([...centers[k]]);
        result.push([...start]);return result.reverse();
      }
      for(let dir=0;dir<4;dir++){
        const x=i%w+steps[dir][0],z=Math.floor(i/w)+steps[dir][1],next=z*w+x;
        if(x<0||x>=w||z<0||z>=h||previous[next]!==-2)continue;
        const edge=i*4+dir;
        if(!edges[edge]){
          const value=clear(centers[i],centers[next])?1:-1;
          edges[edge]=value;edges[next*4+(dir^1)]=value;
        }
        if(edges[edge]>0){previous[next]=i;queue[tail++]=next;}
      }
    }
    return [];
  }
  function move(p,delta){
    if(!inside(p)||!finite(delta)||Math.hypot(...delta)>1)throw RangeError('invalid floor move');
    const end=p.map((v,i)=>Math.max(lower[i],Math.min(upper[i],v+delta[i])));
    const nearby=solids.filter((_,i)=>intersects(p,end,footprints[i]));
    if(!nearby.length)return end;
    // Include neighbours touching the axis-aligned movement envelope: a slide
    // can touch a second wall which did not intersect the original diagonal.
    const candidates=solids.filter((_,i)=>{const r=footprints[i];return r[0]<=Math.max(p[0],end[0])&&r[2]>=Math.min(p[0],end[0])&&
      r[1]<=Math.max(p[1],end[1])&&r[3]>=Math.min(p[1],end[1]);});
    const result=moveAndSlideAABB([p[0],HEIGHT/2,p[1]],[end[0]-p[0],0,end[1]-p[1]],1,EXTENTS,candidates);
    if(result.truncated)return [...p];
    return [result.position[0],result.position[2]].map((v,i)=>Math.max(lower[i],Math.min(upper[i],v)));
  }
  return Object.freeze({clear,route,move});
}
