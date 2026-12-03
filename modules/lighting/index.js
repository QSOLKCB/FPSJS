// SPDX-License-Identifier: Apache-2.0
import {faceNormal} from '../proving-ground/mesh.js';
// Metres in the same right-handed, Y-up space as the static range.
const unit = v => Object.freeze(v.map(x => x / Math.hypot(...v)));
export const KEY_DIRECTION = unit([-.58, 1, .38]); // from surface toward light
export const MAP_SIZE = 256;
export const CHART_SIZE = 32;
export const BASIN_CHART_SIZE = 16;
export const SHADOW_SIZE = 512;

// A 44-metre orthographic volume encloses the arena in light space.
// Closer to the light gives a smaller depth in WebGL clip coordinates.
export function lightProjection(halfExtent=22) {
  const [x, y, z] = KEY_DIRECTION;
  const right = unit([z, 0, -x]);
  const up = [y * right[2], z * right[0] - x * right[2], -y * right[0]];
  const rows = [right, up, [-x, -y, -z]];
  const m = new Float32Array(16);
  for (let i = 0; i < 3; i++) {
    const row = rows[i];
    for (let j = 0; j < 3; j++) m[j * 4 + i] = row[j] / halfExtent;
    m[12 + i] = (-2 * row[1] + 8.5 * row[2]) / halfExtent;
  }
  m[15] = 1;
  return m;
}

// Each structural box has six charts; duplicated border texels isolate linear
// filtering. UV corners address the centres of the first and last inner texels.
export function chartUV(chart, face, u, v, size=CHART_SIZE) {
  const n = chart * 6 + face, columns = MAP_SIZE / size;
  return [((n % columns) * size + 1.5 + u * (size - 3)) / MAP_SIZE,
          (Math.floor(n / columns) * size + 1.5 + v * (size - 3)) / MAP_SIZE];
}

export function lightingVertices({boxes, vertices, parts, chartSize}) {
  if (parts) {
    const data=new Float32Array(vertices.length), normal=[0,1,0];
    for (const {first,count,lines,surface} of parts) {
      if (!surface) continue;
      const stride=lines ? 2 : 3;
      for (let i=first; i<first+count; i+=stride) {
        if (lines) {normal[0]=0; normal[1]=1; normal[2]=0;}
        else faceNormal(vertices,i,normal);
        for (let j=i; j<i+stride; j++) data.set(normal,j*6);
      }
    }
    return data;
  }
  const data = new Float32Array(boxes.length * 36 * 6);
  for (const [b, {center, size, chart}] of boxes.entries()) {
    for (let k = 0; k < 36; k++) {
      const face = Math.floor(k / 6), axis = face >> 1, i = b * 36 + k;
      data[i * 6 + axis] = face % 2 ? 1 : -1;
      if (chart === undefined) continue;
      const u = axis === 0 ? 2 : 0, v = axis === 1 ? 2 : 1;
      const fraction = a => Math.min(1, Math.max(0, (vertices[i * 6 + a] - center[a]) / size[a] + .5));
      const uv = chartUV(chart, face, fraction(u), fraction(v), chartSize);
      data.set([uv[0], uv[1], 1], i * 6 + 3);
    }
  }
  return data;
}

export function decodeLightmap(encoded) {
  // At most one two-byte run per texel, bounded before decoding.
  if (typeof encoded !== 'string' || encoded.length > 4 * Math.ceil(MAP_SIZE * MAP_SIZE * 2 / 3))
    throw RangeError('invalid lightmap size');
  const runs = atob(encoded), pixels = new Uint8Array(MAP_SIZE * MAP_SIZE);
  let used = 0;
  if (runs.length % 2) throw RangeError('truncated lightmap run');
  for (let i = 0; i < runs.length; i += 2) {
    const count = runs.charCodeAt(i);
    if (!count || used + count > pixels.length) throw RangeError('invalid lightmap run');
    pixels.fill(runs.charCodeAt(i + 1), used, used + count);
    used += count;
  }
  if (used !== pixels.length) throw RangeError('incomplete lightmap');
  return pixels;
}
