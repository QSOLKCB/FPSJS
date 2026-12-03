// SPDX-License-Identifier: Apache-2.0
import {perspective, viewMatrix, multiplyMatrices} from '../../vendor/vanillajs/modules/math/index.js';
import {SURFACES, TILE_SIZE, createSurfaceAtlas} from './index.js';

import {IDENTITY,faceNormal} from '../proving-ground/mesh.js';
import {link} from './program.js';
import {KEY_DIRECTION, SHADOW_SIZE} from '../lighting/index.js';
import {RangeLights} from '../lighting/resources.js';

const vertex = `
attribute vec3 position, color, surface;
uniform mat4 vp, model;
varying vec3 tint, tileUV;
varying float depth;
#ifdef LIGHT
attribute vec3 normal;
uniform vec3 keyDirection;
varying mediump float direct;
#endif
#ifdef BAKED
attribute vec3 chart;
varying mediump vec3 lightUV;
#endif
#ifdef SHADOW
uniform mat4 lightVP;
varying mediump vec3 shadowCoord;
#endif
void main() {
#ifdef LIGHT
  mat3 normals = mat3(cross(model[1].xyz,model[2].xyz), cross(model[2].xyz,model[0].xyz), cross(model[0].xyz,model[1].xyz));
  direct = max(0.0, dot(normalize(normals * normal), keyDirection));
#endif
#ifdef BAKED
  lightUV = chart;
#endif
#ifdef SHADOW
  shadowCoord = (lightVP * model * vec4(position, 1.0)).xyz * 0.5 + 0.5;
#endif
  gl_Position = vp * model * vec4(position, 1.0);
  depth = gl_Position.w;
  tint = color;
  tileUV = surface;
}`;
const fragment = `
precision mediump float;
uniform float fog;
uniform sampler2D atlas;
varying vec3 tint, tileUV;
varying float depth;
#ifdef LIGHT
varying mediump float direct;
#endif
#ifdef BAKED
uniform sampler2D lightmap;
varying mediump vec3 lightUV;
#endif
#ifdef SHADOW
uniform sampler2D shadowMap;
varying mediump vec3 shadowCoord;
float visibility(vec2 offset, float bias) {
  vec2 packedDepth = texture2D(shadowMap, shadowCoord.xy + offset / ${SHADOW_SIZE}.0).rg;
  return step(shadowCoord.z - bias, dot(packedDepth, vec2(1.0, 1.0 / 255.0)));
}
#endif
void main() {
  vec2 texel = floor(fract(tileUV.xy) * ${TILE_SIZE}.0) + 0.5;
  texel.x += floor(tileUV.z + 0.5) * ${TILE_SIZE}.0;
  vec3 albedo = tint * texture2D(atlas, texel / vec2(${TILE_SIZE * 8}.0, ${TILE_SIZE}.0)).rgb;
#ifdef LIGHT
  float irradiance = direct;
#ifdef BAKED
  if (lightUV.z > 0.5) irradiance = texture2D(lightmap, lightUV.xy).r;
#endif
#ifdef SHADOW
  float bias = 0.0015 + (1.0 - direct) * 0.003;
  irradiance *= 0.25 * (visibility(vec2(-0.5, -0.5), bias) + visibility(vec2(0.5, -0.5), bias)
                     + visibility(vec2(-0.5, 0.5), bias) + visibility(vec2(0.5, 0.5), bias));
#endif
  // Signal strips are emissive. Other materials receive cool fill and a warm key.
  if (abs(tileUV.z - 6.0) > 0.5) albedo *= vec3(0.50, 0.57, 0.66) + vec3(0.91, 0.77, 0.61) * irradiance;
#endif
  gl_FragColor = vec4(mix(vec3(0.018, 0.03, 0.05), albedo, exp(-max(0.0, depth) * fog)), 1.0);
}`;

// Dominant-face UVs for original articulated parts. Coordinates stay local
// to the moving piece, so the surface pattern follows each joint.
function articulatedUVs(vertices,parts) {
  const data=new Float32Array(vertices.length/2);
  const normal=[0,0,0];
  for (const {first,count,lines,surface} of parts) {
    if (!surface) continue;
    const {tile,repeats}=SURFACES[surface];
    const stride=lines ? 2 : 3;
    for (let i=first; i<first+count; i+=stride) {
      let u=0, v=1;
      if (!lines) {
        faceNormal(vertices,i,normal);
        const nx=Math.abs(normal[0]), ny=Math.abs(normal[1]), nz=Math.abs(normal[2]);
        if (nx>=ny && nx>=nz) u=2;
        else if (ny>=nz) v=2;
      }
      for (let j=i; j<i+stride; j++) {
        data[j*3]=vertices[j*6+u]*repeats;
        data[j*3+1]=vertices[j*6+v]*repeats;
        data[j*3+2]=tile;
      }
    }
  }
  return data;
}

export function surfaceVertices({boxes,vertices,parts}) {
  if (parts) return articulatedUVs(vertices,parts);
  const data = new Float32Array(boxes.length * 36 * 3);
  for (let b = 0; b < boxes.length; b++) {
    const {surface, center, size} = boxes[b];
    const {tile, repeats} = SURFACES[surface];
    for (let k = 0; k < 36; k++) {
      // Pinned box topology emits six vertices per face, in -X,+X,-Y,+Y,-Z,+Z order.
      const axis = Math.floor(k / 12);
      const u = axis === 0 ? 2 : 0;
      const v = axis === 1 ? 2 : 1;
      const i = b * 36 + k;
      data[i * 3] = (vertices[i * 6 + u] - center[u] + size[u] / 2) * repeats;
      data[i * 3 + 1] = (vertices[i * 6 + v] - center[v] + size[v] / 2) * repeats;
      data[i * 3 + 2] = tile;
    }
  }
  return data;
}

export class MaterialPass {
  constructor(renderer, geometry, courseId='range') {
    this.renderer = renderer;
    const {gl} = renderer;
    this.offsets = [];
    this.geometry = geometry;
    this.courseId = courseId;
    this.programs = new Map();
    try {
      this.buffer = gl.createBuffer();
      this.texture = gl.createTexture();
      if (!this.buffer || !this.texture) throw Error('WebGL surface allocation failed');
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      const bytes = geometry.reduce((n, group) => n + group.vertices.length * 2, 0);
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
      let offset = 0;
      for (const group of geometry) {
        const data = surfaceVertices(group);
        this.offsets.push(offset);
        gl.bufferSubData(gl.ARRAY_BUFFER, offset, data);
        offset += data.byteLength;
      }
      const atlas = createSurfaceAtlas();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlas.width, atlas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.pixels);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL surface upload failed');
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  prepare(profile) {
    if (this.programs.has(profile)) return;
    const {gl} = this.renderer;
    let defines = '';
    if (profile !== 'material') {
      if (!this.lights) this.lights = new RangeLights(this.renderer,this.geometry,this.courseId);
      this.lights.prepare(profile);
      defines = '#define LIGHT\n';
      if (profile === 'baked') defines += '#define BAKED\n';
      if (profile === 'shadow') defines += '#define SHADOW\n';
    }
    const program = link(this.renderer, defines + vertex, defines + fragment);
    const attr = name => gl.getAttribLocation(program, name);
    const uniform = name => gl.getUniformLocation(program, name);
    const locations = {program, surface: attr('surface'), normal: attr('normal'), chart: attr('chart'),
      vp: uniform('vp'), model: uniform('model'), fog: uniform('fog'), lightVP: uniform('lightVP')};
    gl.useProgram(program);
    gl.uniform1i(uniform('atlas'), 0);
    if (profile !== 'material') gl.uniform3fv(uniform('keyDirection'), KEY_DIRECTION);
    if (profile === 'baked') gl.uniform1i(uniform('lightmap'), 1);
    if (profile === 'shadow') gl.uniform1i(uniform('shadowMap'), 1);
    this.programs.set(profile, locations);
  }

  begin(world, profile, meshes, drawActors, fog=.009) {
    this.active = this.programs.get(profile);
    if (profile === 'shadow') this.lights.shadow.render(world,meshes,drawActors);
    const {gl, canvas} = this.renderer;
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(rect.width * dpr)), height = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.active.program);
    gl.uniform1f(this.active.fog,fog);
    gl.uniformMatrix4fv(this.active.model,false,IDENTITY);
    if (profile === 'baked' || profile === 'shadow') {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, profile === 'baked' ? this.lights.baked : this.lights.shadow.texture);
    }
    if (profile === 'shadow') gl.uniformMatrix4fv(this.active.lightVP, false, this.lights.shadow.matrix);
    gl.uniformMatrix4fv(this.active.vp, false, multiplyMatrices(
      perspective(world.view.fov, width / height), viewMatrix(world.origin, world.aim.orientation)));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.enableVertexAttribArray(this.active.surface);
    if (this.active.normal >= 0) gl.enableVertexAttribArray(this.active.normal);
    if (this.active.chart >= 0) gl.enableVertexAttribArray(this.active.chart);
  }

  bindGroup(index) {
    const {gl} = this.renderer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.vertexAttribPointer(this.active.surface, 3, gl.FLOAT, false, 12, this.offsets[index]);
    if (this.active.normal >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lights.buffer);
      const offset = this.lights.offsets[index];
      gl.vertexAttribPointer(this.active.normal, 3, gl.FLOAT, false, 24, offset);
      if (this.active.chart >= 0) gl.vertexAttribPointer(this.active.chart, 3, gl.FLOAT, false, 24, offset + 12);
    }
  }

  draw(mesh,index) {
    this.bindGroup(index);
    this.renderer.draw(mesh);
  }

  end() {
    const {gl} = this.renderer;
    gl.disableVertexAttribArray(this.active.surface);
    if (this.active.normal >= 0) gl.disableVertexAttribArray(this.active.normal);
    if (this.active.chart >= 0) gl.disableVertexAttribArray(this.active.chart);
  }

  dispose() {
    const {gl} = this.renderer;
    if (this.buffer) gl.deleteBuffer(this.buffer);
    if (this.texture) gl.deleteTexture(this.texture);
    this.lights?.dispose();
    for (const {program} of this.programs.values()) gl.deleteProgram(program);
  }
}
