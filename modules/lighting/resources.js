// SPDX-License-Identifier: Apache-2.0
import {link} from '../materials/program.js';
import {visibleMesh} from '../proving-ground/scene.js';
import {MAP_SIZE, SHADOW_SIZE, decodeLightmap, lightingVertices, lightProjection} from './index.js';
import {RANGE_LIGHTMAP} from './range-lightmap.js';

import {BASIN_LIGHTMAP} from './basin-lightmap.js';

const depthVertex = `
attribute vec3 position;
uniform mat4 lightVP;
void main() { gl_Position = lightVP * vec4(position, 1.0); }`;
const depthFragment = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
void main() {
  float d = gl_FragCoord.z * 255.0;
  gl_FragColor = vec4(floor(d) / 255.0, fract(d), 0.0, 1.0);
}`;

function mapTexture(gl, size, format, pixels, filter) {
  const texture = gl.createTexture();
  if (!texture) throw Error('WebGL light texture allocation failed');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, format, size, size, 0, format, gl.UNSIGNED_BYTE, pixels);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (gl.getError() !== gl.NO_ERROR) {
    gl.deleteTexture(texture);
    throw Error('WebGL light texture upload failed');
  }
  return texture;
}

class ShadowMap {
  constructor(renderer,courseId) {
    this.renderer = renderer;
    const {gl} = renderer;
    this.matrix = lightProjection(courseId==='relay-basin' ? 32 : 22);
    const previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    try {
      this.program = link(renderer, depthVertex, depthFragment);
      this.lightVP = gl.getUniformLocation(this.program, 'lightVP');
      this.texture = mapTexture(gl, SHADOW_SIZE, gl.RGBA, null, gl.NEAREST);
      this.framebuffer = gl.createFramebuffer();
      this.depth = gl.createRenderbuffer();
      if (!this.framebuffer || !this.depth) throw Error('WebGL shadow allocation failed');
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHADOW_SIZE, SHADOW_SIZE);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || gl.getError() !== gl.NO_ERROR)
        throw Error('WebGL shadow framebuffer incomplete');
    } catch (error) {
      this.dispose();
      throw error;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, previous);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    }
  }

  render(world, meshes, drawActors) {
    const {gl} = this.renderer;
    const previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const dither = gl.isEnabled(gl.DITHER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    try {
      gl.disable(gl.DITHER);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.uniformMatrix4fv(this.lightVP, false, this.matrix);
      for (let i = 0; i < meshes.length; i++) {
        if (visibleMesh(world, i)) this.renderer.draw(meshes[i]);
      }
      drawActors?.(world,this.matrix,this.lightVP);
    } finally {
      if (dither) gl.enable(gl.DITHER);
      gl.clearColor(.018, .03, .05, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, previous);
    }
  }

  dispose() {
    const {gl} = this.renderer;
    if (this.framebuffer) gl.deleteFramebuffer(this.framebuffer);
    if (this.depth) gl.deleteRenderbuffer(this.depth);
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.program) gl.deleteProgram(this.program);
  }
}

export class RangeLights {
  constructor(renderer, geometry, courseId='range') {
    this.courseId=courseId;
    const {gl} = renderer;
    this.renderer = renderer;
    this.offsets = [];
    this.buffer = gl.createBuffer();
    if (!this.buffer) throw Error('WebGL lighting buffer allocation failed');
    try {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, geometry.reduce((n, g) => n + g.vertices.byteLength, 0), gl.STATIC_DRAW);
      let offset = 0;
      for (const group of geometry) {
        const data = lightingVertices(group);
        this.offsets.push(offset);
        gl.bufferSubData(gl.ARRAY_BUFFER, offset, data);
        offset += data.byteLength;
      }
      if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL lighting upload failed');
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  prepare(profile) {
    const {gl} = this.renderer;
    if (profile === 'baked' && !this.baked)
      this.baked = mapTexture(gl, MAP_SIZE, gl.LUMINANCE, decodeLightmap(this.courseId==='relay-basin' ? BASIN_LIGHTMAP : RANGE_LIGHTMAP), gl.LINEAR);
    if (profile === 'shadow' && !this.shadow) this.shadow = new ShadowMap(this.renderer,this.courseId);
  }

  dispose() {
    const {gl} = this.renderer;
    this.shadow?.dispose();
    if (this.baked) gl.deleteTexture(this.baked);
    gl.deleteBuffer(this.buffer);
  }
}
