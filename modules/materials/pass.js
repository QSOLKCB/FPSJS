// SPDX-License-Identifier: Apache-2.0
import {perspective, viewMatrix, multiplyMatrices} from '../../vendor/vanillajs/modules/math/index.js';
import {SURFACES, TILE_SIZE, createSurfaceAtlas} from './index.js';

const vertex = `
attribute vec3 position, color, surface;
uniform mat4 vp;
varying vec3 tint, tileUV;
varying float depth;
void main() {
  gl_Position = vp * vec4(position, 1.0);
  depth = gl_Position.w;
  tint = color;
  tileUV = surface;
}`;
const fragment = `
precision mediump float;
uniform sampler2D atlas;
varying vec3 tint, tileUV;
varying float depth;
void main() {
  vec2 texel = floor(fract(tileUV.xy) * ${TILE_SIZE}.0) + 0.5;
  texel.x += floor(tileUV.z + 0.5) * ${TILE_SIZE}.0;
  vec3 albedo = tint * texture2D(atlas, texel / vec2(${TILE_SIZE * 8}.0, ${TILE_SIZE}.0)).rgb;
  gl_FragColor = vec4(mix(vec3(0.018, 0.03, 0.05), albedo, exp(-max(0.0, depth) * 0.009)), 1.0);
}`;

function link(renderer, vertexSource, fragmentSource) {
  const {gl} = renderer;
  const program = gl.createProgram();
  if (!program) throw Error('WebGL program allocation failed');
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      if (!shader) throw Error('WebGL shader allocation failed');
      try {
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      } finally {
        gl.deleteShader(shader);
      }
    }
    // Both programs draw the very same XYZ/RGB mesh via the pinned Renderer.
    gl.bindAttribLocation(program, renderer.position, 'position');
    gl.bindAttribLocation(program, renderer.color, 'color');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}

export function surfaceVertices({boxes, vertices}) {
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
  constructor(renderer, geometry) {
    this.renderer = renderer;
    const {gl} = renderer;
    this.offsets = [];
    try {
      this.program = link(renderer, vertex, fragment);
      this.surface = gl.getAttribLocation(this.program, 'surface');
      this.vp = gl.getUniformLocation(this.program, 'vp');
      this.buffer = gl.createBuffer();
      this.texture = gl.createTexture();
      if (!this.buffer || !this.texture) throw Error('WebGL surface allocation failed');
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      const bytes = geometry.reduce((n, group) => n + group.boxes.length * 36 * 12, 0);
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

  begin(world) {
    const {gl, canvas} = this.renderer;
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(rect.width * dpr)), height = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.vp, false, multiplyMatrices(
      perspective(world.view.fov, width / height), viewMatrix(world.origin, world.aim.orientation)));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.enableVertexAttribArray(this.surface);
  }

  draw(mesh, index) {
    const {gl} = this.renderer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.vertexAttribPointer(this.surface, 3, gl.FLOAT, false, 12, this.offsets[index]);
    this.renderer.draw(mesh);
  }

  end() { this.renderer.gl.disableVertexAttribArray(this.surface); }

  dispose() {
    const {gl} = this.renderer;
    if (this.buffer) gl.deleteBuffer(this.buffer);
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.program) gl.deleteProgram(this.program);
  }
}
