// SPDX-License-Identifier: Apache-2.0
import {quatMultiply} from '../../vendor/vanillajs/modules/math/index.js';

export function orientation(yaw,pitch){
  return quatMultiply([0,Math.sin(yaw/2),0,Math.cos(yaw/2)],[Math.sin(pitch/2),0,0,Math.cos(pitch/2)]);
}
export class OrbitCamera {
  #unbind=null;
  constructor(){
    this.target=[0,0,0];this.distance=5;this.yaw=.55;this.pitch=-.32;
  }
  fit(cloud,aspect=1){
    if(!cloud.length)return;
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(const {center,scale} of cloud){
      const r=3*Math.max(...scale);
      for(let k=0;k<3;k++){min[k]=Math.min(min[k],center[k]-r);max[k]=Math.max(max[k],center[k]+r);}
    }
    this.target=min.map((lo,i)=>(lo+max[i])/2);
    let radius=0;
    for(const {center,scale} of cloud)radius=Math.max(radius,Math.hypot(...center.map((v,i)=>v-this.target[i]))+3*Math.max(...scale));
    const halfFov=Math.atan(Math.tan(.95/2)*Math.min(1,Math.max(.01,aspect)));
    this.distance=Math.max(.12,1.04*radius/Math.sin(halfFov));
  }
  pose(){
    const c=Math.cos(this.pitch),d=this.distance;
    return {position:[this.target[0]+d*Math.sin(this.yaw)*c,this.target[1]-d*Math.sin(this.pitch),
      this.target[2]+d*Math.cos(this.yaw)*c],orientation:orientation(this.yaw,this.pitch)};
  }
  detach(){this.#unbind?.();}
  attach(canvas,redraw){
    this.detach();
    const bindings=new AbortController();
    const on=(type,handler,options={})=>canvas.addEventListener(type,handler,{...options,signal:bindings.signal});
    let drag=null;
    on('pointerdown',e=>{
      if(e.button!==0||drag)return;
      canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    });
    on('pointermove',e=>{
      if(drag?.id!==e.pointerId)return;
      this.yaw-=(e.clientX-drag.x)*.008;
      this.pitch=Math.max(-1.5,Math.min(1.5,this.pitch+(e.clientY-drag.y)*.008));
      drag.x=e.clientX;drag.y=e.clientY;redraw();
    });
    on('lostpointercapture',()=>{drag=null;});
    on('wheel',e=>{
      e.preventDefault();this.distance=Math.max(.15,Math.min(3000,this.distance*Math.exp(Math.sign(e.deltaY)*.14)));redraw();
    },{passive:false});
    on('keydown',e=>{
      const turn={ArrowLeft:-.12,ArrowRight:.12},tilt={ArrowUp:-.10,ArrowDown:.10};
      if(Object.hasOwn(turn,e.key))this.yaw+=turn[e.key];
      else if(Object.hasOwn(tilt,e.key))this.pitch=Math.max(-1.5,Math.min(1.5,this.pitch+tilt[e.key]));
      else if(['+','=','-'].includes(e.key))this.distance=Math.max(.15,Math.min(3000,this.distance*(e.key==='-'?1.15:1/1.15)));
      else return;
      e.preventDefault();redraw();
    });
    const detach=()=>{
      bindings.abort();
      if(drag&&canvas.hasPointerCapture(drag.id))canvas.releasePointerCapture(drag.id);
      drag=null;
      if(this.#unbind===detach)this.#unbind=null;
    };
    this.#unbind=detach;
    return detach;
  }
}
