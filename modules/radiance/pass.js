// SPDX-License-Identifier: Apache-2.0
import {rotate} from '../../vendor/vanillajs/modules/math/index.js';
import {link} from '../materials/program.js';
import {gaussian,SPLAT_LIMIT} from './splats.js';

const VERTEX=`attribute vec3 position;attribute vec4 color;attribute vec2 delta;
varying vec4 ink;varying vec2 radius;
void main(){gl_Position=vec4(position,1.);ink=color;radius=delta;}`;
const FRAGMENT=`precision mediump float;varying vec4 ink;varying vec2 radius;
void main(){float r=dot(radius,radius);if(r>9.)discard;
float a=ink.a*exp(-.5*r);gl_FragColor=vec4(ink.rgb*a,a);}`;
const CORNERS=[[-3,-3],[3,-3],[3,3],[-3,-3],[3,3],[-3,3]];
const STRIDE=9;
function prepare(row){
  const g=gaussian(row.center,row.scale,row.rotation,row.rgba);
  const axes=g.scale.map((s,i)=>{
    const axis=[0,0,0];axis[i]=s;
    return rotate(g.rotation,axis);
  });
  return {g,axes};
}

// Project the three rotated covariance axes by the perspective Jacobian.
// Cholesky factors transform a unit Gaussian quad into the projected ellipse.
export class GaussianPass {
  constructor(renderer){
    this.gl=renderer.gl;this.rows=[];
    this.program=link(renderer,VERTEX,FRAGMENT);
    const gl=this.gl;
    this.pos=gl.getAttribLocation(this.program,'position');
    this.color=gl.getAttribLocation(this.program,'color');
    this.delta=gl.getAttribLocation(this.program,'delta');
    this.buffer=gl.createBuffer();
    if(!this.buffer){gl.deleteProgram(this.program);throw Error('Gaussian buffer allocation failed');}
    this.stateKey=new Float64Array(22);
    this.count=0;
  }
  setCloud(cloud){
    if(!Array.isArray(cloud)||cloud.length>SPLAT_LIMIT)throw RangeError('Gaussian count');
    const rows=cloud.map(prepare);
    const vertices=new Float32Array(rows.length*6*STRIDE);
    const projected=new Float64Array(rows.length*6);
    const order=Array.from(rows,(_,i)=>i);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER,this.buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER,vertices.byteLength,this.gl.DYNAMIC_DRAW);
    this.rows=rows;this.vertices=vertices;this.projected=projected;this.order=order;
    this.stateKey.fill(NaN);this.count=0;
  }
  #project(view,p,width,height){
    const key=this.stateKey;
    let changed=false;
    for(let i=0;i<22;i++){
      const v=i<16?view[i]:i===16?p[0]:i===17?p[5]:i===18?p[10]:i===19?p[14]:i===20?width:height;
      if(v!==key[i])changed=true;
      key[i]=v;
    }
    if(!changed)return;
    let visible=0;
    const proj=this.projected,fx=p[0],fy=p[5];
    for(let i=0;i<this.rows.length;i++){
      const {g,axes}=this.rows[i],[x,y,z]=g.center;
      const depth=-(view[2]*x+view[6]*y+view[10]*z+view[14]);
      const clipZ=p[14]/depth-p[10];
      if(depth<=0||clipZ < -1||clipZ>1||!g.rgba[3])continue;
      const u=(view[0]*x+view[4]*y+view[8]*z+view[12])/depth;
      const v=(view[1]*x+view[5]*y+view[9]*z+view[13])/depth;
      let xx=1/(width*width),xy=0,yy=1/(height*height);
      for(const [a,b,c] of axes){
        const az=view[2]*a+view[6]*b+view[10]*c;
        const dx=fx/depth*(view[0]*a+view[4]*b+view[8]*c+u*az);
        const dy=fy/depth*(view[1]*a+view[5]*b+view[9]*c+v*az);
        xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;
      }
      const cx=u*fx,cy=v*fy,sx=Math.sqrt(xx),sy=Math.sqrt(yy);
      if(Math.abs(cx)>1+3*sx||Math.abs(cy)>1+3*sy)continue;
      const shear=xy/sx,k=i*6;
      proj[k]=cx;proj[k+1]=cy;proj[k+2]=clipZ;
      proj[k+3]=sx;proj[k+4]=shear;proj[k+5]=Math.sqrt(Math.max(0,yy-shear*shear));
      this.order[visible++]=i;
    }
    this.order.length=visible;
    this.order.sort((a,b)=>proj[b*6+2]-proj[a*6+2]||a-b);
    let out=0;
    for(const i of this.order){
      const k=i*6,rgba=this.rows[i].g.rgba;
      for(const [dx,dy] of CORNERS){
        this.vertices[out++]=proj[k]+dx*proj[k+3];
        this.vertices[out++]=proj[k+1]+dx*proj[k+4]+dy*proj[k+5];
        this.vertices[out++]=proj[k+2];
        this.vertices.set(rgba,out);out+=4;
        this.vertices[out++]=dx;this.vertices[out++]=dy;
      }
    }
    this.count=visible;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER,this.buffer);
    if(out)this.gl.bufferSubData(this.gl.ARRAY_BUFFER,0,this.vertices.subarray(0,out));
  }
  draw(view,projection,width,height){
    if(!this.rows.length)return;
    this.#project(view,projection,width,height);
    if(!this.count)return;
    const gl=this.gl;
    gl.useProgram(this.program);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    for(const [attr,n,offset] of [[this.pos,3,0],[this.color,4,12],[this.delta,2,28]]){
      gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,n,gl.FLOAT,false,STRIDE*4,offset);
    }
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
    try{gl.drawArrays(gl.TRIANGLES,0,this.count*6);}
    finally{
      gl.depthMask(true);gl.disable(gl.BLEND);
      for(const attr of [this.pos,this.color,this.delta])gl.disableVertexAttribArray(attr);
    }
  }
  dispose(){this.gl.deleteBuffer(this.buffer);this.gl.deleteProgram(this.program);}
}
