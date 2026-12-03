// SPDX-License-Identifier: Apache-2.0
export const FX_LIMITS=Object.freeze({decals:32, sparks:96, decalTicks:600, sparksPerImpact:6});
const CORNERS=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
const TOLERANCE=.0001;

// Combat3D supplies the accepted impact point, but does not publish a wall
// normal. Match the point to a finite face of the arena for presentation.
function locateFace(point,solids){
  let best=null,nearest=TOLERANCE;
  for(const {box} of solids){
    if(point.some((p,i)=>p<box.min[i]-TOLERANCE||p>box.max[i]+TOLERANCE))continue;
    for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
      const plane=sign<0?box.min[axis]:box.max[axis];
      const distance=Math.abs(point[axis]-plane);
      if(distance<nearest){nearest=distance;best={box,axis,sign,plane};}
    }
  }
  return best;
}

// Fixed slots, deterministic oldest-insertion replacement. Lifetime is counted
// in accepted simulation ticks so pausing and render cadence cannot age effects.
export class ImpactEffects {
  constructor(){
    this.decals=Array.from({length:FX_LIMITS.decals},()=>({life:0}));
    this.sparks=Array.from({length:FX_LIMITS.sparks},()=>({life:0}));
    this.nextDecal=0;
    this.nextSpark=0;
  }
  reset(){
    for(const decal of this.decals)decal.life=0;
    for(const spark of this.sparks)spark.life=0;
    this.nextDecal=this.nextSpark=0;
  }
  step(events,solids){
    for(const decal of this.decals)if(decal.life>0)decal.life--;
    for(const spark of this.sparks)if(spark.life>0){
      spark.life--;
      spark.x+=spark.dx;spark.y+=spark.dy;spark.z+=spark.dz;
      spark.dy-=.0015;
    }
    for(const event of events){
      if(event.type!=='impact')continue;
      const {point,shot}=event;
      const face=event.part==='wall'?locateFace(point,solids):null;
      if(face){
        const {box,axis,sign,plane}=face;
        const u=(axis+1)%3,v=(axis+2)%3,r=.105;
        const decal=this.decals[this.nextDecal];
        Object.assign(decal,{axis,u,v,plane:plane+sign*.007,
          u0:Math.max(box.min[u],point[u]-r),u1:Math.min(box.max[u],point[u]+r),
          v0:Math.max(box.min[v],point[v]-r),v1:Math.min(box.max[v],point[v]+r),
          life:FX_LIMITS.decalTicks});
        this.nextDecal=(this.nextDecal+1)%this.decals.length;
      }
      for(let i=0;i<FX_LIMITS.sparksPerImpact;i++){
        const spark=this.sparks[this.nextSpark],angle=(shot+i)*2.39996;
        let dx=.035*Math.cos(angle),dy=.018+.009*i,dz=.035*Math.sin(angle);
        if(face?.axis===0)dx=face.sign*(.015+Math.abs(dx));
        if(face?.axis===1)dy=face.sign*(.015+Math.abs(dy));
        if(face?.axis===2)dz=face.sign*(.015+Math.abs(dz));
        Object.assign(spark,{x:point[0]+dx,y:point[1]+dy,z:point[2]+dz,dx,dy,dz,life:16+i*2});
        this.nextSpark=(this.nextSpark+1)%this.sparks.length;
      }
    }
  }
}

// Reuse CPU streams and GPU buffers. All vertices share the scene depth test.
export class ImpactMeshes {
  constructor(renderer){
    this.renderer=renderer;
    this.faces=new Float32Array(FX_LIMITS.decals*6*6);
    this.lines=new Float32Array(FX_LIMITS.sparks*2*6);
    this.decalMesh=renderer.mesh(this.faces);
    this.sparkMesh=renderer.mesh(this.lines,'lines');
  }
  draw(effects){
    let n=0;
    for(const d of effects.decals)if(d.life>0){
      for(const [i,j] of CORNERS){
        this.faces[n+d.axis]=d.plane;
        this.faces[n+d.u]=i?d.u1:d.u0;
        this.faces[n+d.v]=j?d.v1:d.v0;
        this.faces[n+3]=.095;this.faces[n+4]=.062;this.faces[n+5]=.04;
        n+=6;
      }
    }
    if(n){
      this.renderer.update(this.decalMesh,this.faces.subarray(0,n));
      // Bias only rasterized decal depth by two hardware units. Preserve the
      // caller's polygon offset settings for subsequent scene and rig draws.
      const gl=this.renderer.gl,enabled=gl.isEnabled(gl.POLYGON_OFFSET_FILL);
      const factor=gl.getParameter(gl.POLYGON_OFFSET_FACTOR),units=gl.getParameter(gl.POLYGON_OFFSET_UNITS);
      gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(0,-2);
      try{this.renderer.draw(this.decalMesh);}
      finally{
        gl.polygonOffset(factor,units);
        if(!enabled)gl.disable(gl.POLYGON_OFFSET_FILL);
      }
    }
    n=0;
    for(const s of effects.sparks)if(s.life>0){
      this.lines[n++]=s.x;this.lines[n++]=s.y;this.lines[n++]=s.z;
      this.lines[n++]=1;this.lines[n++]=.8;this.lines[n++]=.38;
      this.lines[n++]=s.x-s.dx*1.6;this.lines[n++]=s.y-s.dy*1.6;this.lines[n++]=s.z-s.dz*1.6;
      this.lines[n++]=.95;this.lines[n++]=.34;this.lines[n++]=.08;
    }
    if(n){
      this.renderer.update(this.sparkMesh,this.lines.subarray(0,n));
      this.renderer.draw(this.sparkMesh);
    }
  }
}
