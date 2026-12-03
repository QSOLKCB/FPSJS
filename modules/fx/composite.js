// SPDX-License-Identifier: Apache-2.0
// One bounded RGBA8 scene target and one depth attachment. Nine linear samples
// spread bright scene fragments before their additive composite with the base.
export const MAX_SCENE_EDGE=1280;
const vertex=`attribute vec2 corner;
varying vec2 uv;
void main(){uv=corner*.5+.5;gl_Position=vec4(corner,0.,1.);}`;
const fragment=`precision mediump float;
uniform sampler2D scene;
uniform vec2 spread;
varying vec2 uv;
vec3 bright(vec2 offset){
  vec3 color=texture2D(scene,uv+offset*spread).rgb;
  return color*smoothstep(.46,.80,max(color.r,max(color.g,color.b)));
}
void main(){
  vec3 base=texture2D(scene,uv).rgb;
  vec3 halo=4.*bright(vec2(0.));
  halo+=2.*(bright(vec2(1.,0.))+bright(vec2(-1.,0.))+bright(vec2(0.,1.))+bright(vec2(0.,-1.)));
  halo+=bright(vec2(1.,1.))+bright(vec2(-1.,1.))+bright(vec2(1.,-1.))+bright(vec2(-1.,-1.));
  gl_FragColor=vec4(base+halo*(.7/16.),1.);
}`;

function attach(gl,program,type,source){
  const shader=gl.createShader(type);
  if(!shader)throw Error('FX shader unavailable');
  try{
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }finally{gl.deleteShader(shader);}
}

export class BloomComposite {
  constructor(gl){
    this.gl=gl;
    this.limit=Math.min(MAX_SCENE_EDGE,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    this.width=0;this.height=0;this.ready=false;
    try{
      this.program=gl.createProgram();this.quad=gl.createBuffer();
      this.target=gl.createFramebuffer();this.color=gl.createTexture();this.depth=gl.createRenderbuffer();
      if(!this.program||!this.quad||!this.target||!this.color||!this.depth)throw Error('FX target unavailable');
      attach(gl,this.program,gl.VERTEX_SHADER,vertex);
      attach(gl,this.program,gl.FRAGMENT_SHADER,fragment);
      gl.bindAttribLocation(this.program,0,'corner');
      gl.linkProgram(this.program);
      if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.program));
      this.spread=gl.getUniformLocation(this.program,'spread');
      gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D,this.color);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D,null);
    }catch(error){this.dispose();throw error;}
  }
  begin(){
    const gl=this.gl;
    const scale=Math.min(1,this.limit/Math.max(gl.drawingBufferWidth,gl.drawingBufferHeight));
    const width=Math.max(1,Math.round(gl.drawingBufferWidth*scale));
    const height=Math.max(1,Math.round(gl.drawingBufferHeight*scale));
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.target);
    if(width!==this.width||height!==this.height){
      this.width=width;this.height=height;
      gl.bindTexture(gl.TEXTURE_2D,this.color);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.color,0);
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindRenderbuffer(gl.RENDERBUFFER,this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,width,height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.depth);
      gl.bindRenderbuffer(gl.RENDERBUFFER,null);
      this.ready=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    }
    if(!this.ready){gl.bindFramebuffer(gl.FRAMEBUFFER,null);return false;}
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    return true;
  }
  present(renderer){
    const gl=this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.color);
    gl.uniform2f(this.spread,3/this.width,3/this.height);
    gl.disableVertexAttribArray(renderer.color);
    gl.disableVertexAttribArray(renderer.position);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.disableVertexAttribArray(0);
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.enable(gl.DEPTH_TEST);
  }
  dispose(){
    const gl=this.gl;
    gl.deleteFramebuffer(this.target);gl.deleteTexture(this.color);gl.deleteRenderbuffer(this.depth);
    gl.deleteBuffer(this.quad);gl.deleteProgram(this.program);
  }
}
