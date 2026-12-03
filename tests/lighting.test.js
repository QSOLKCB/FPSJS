// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {CHART_SIZE, KEY_DIRECTION, MAP_SIZE, chartUV, decodeLightmap, lightingVertices, lightProjection} from '../modules/lighting/index.js';
import {RANGE_LIGHTMAP} from '../modules/lighting/range-lightmap.js';
import {rangeGeometry} from '../modules/proving-ground/scene.js';

test('static face charts are distinct and bounded; moving or removable geometry has no baked chart', () => {
  const charts = new Set();
  for (const group of rangeGeometry()) {
    const data = lightingVertices(group);
    assert.equal(data.length, group.vertices.length);
    for (const [b, {chart}] of group.boxes.entries()) {
      for (let face = 0; face < 6; face++) {
        const first = (b * 36 + face * 6) * 6, axis = face >> 1;
        const normal = [0, 0, 0];
        normal[axis] = face % 2 ? 1 : -1;
        const uv = [];
        for (let k = 0; k < 6; k++) {
          const i = first + k * 6;
          assert.deepEqual([...data.slice(i, i + 3)], normal);
          assert.equal(data[i + 5], chart === undefined ? 0 : 1);
          uv.push([...data.slice(i + 3, i + 5)]);
        }
        if (chart === undefined) continue;
        const lo = chartUV(chart, face, 0, 0), hi = chartUV(chart, face, 1, 1);
        for (let j = 0; j < 2; j++) {
          assert.ok(lo[j] > 0 && hi[j] < 1);
          assert.ok(Math.abs(Math.min(...uv.map(a => a[j])) - lo[j]) < .00001);
          assert.ok(Math.abs(Math.max(...uv.map(a => a[j])) - hi[j]) < .00001);
        }
        charts.add(lo.join(','));
      }
    }
  }
  assert.equal(charts.size, 54);
});

test('shipped bake contains both lit and occluded deck samples with isolated tile gutters', () => {
  const pixels = decodeLightmap(RANGE_LIGHTMAP);
  const sample = (x, z) => {
    // Chart zero is the deck; +Y is face 3, spanning x[-9,9], z[-25,8].
    const [u, v] = chartUV(0, 3, (x + 9) / 18, (z + 25) / 33);
    return pixels[Math.floor(v * MAP_SIZE) * MAP_SIZE + Math.floor(u * MAP_SIZE)];
  };
  assert.equal(sample(0, -12), Math.round(KEY_DIRECTION[1] * 255));
  assert.equal(sample(6.5, 2), 0); // under the solid overhead slab
  for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x += CHART_SIZE) {
    assert.equal(pixels[y * MAP_SIZE + x], pixels[y * MAP_SIZE + x + 1]);
  }
  for (const invalid of ['', 'AQ==', 'AAA=', 'AQE=', 'A'.repeat(180000)]) {
    assert.throws(() => decodeLightmap(invalid));
  }
});

test('shadow projection covers all meshes and orders occluders toward the key before receivers', () => {
  const m = lightProjection();
  const clip = (p, row) => m[12 + row] + p.reduce((sum, x, i) => sum + m[i * 4 + row] * x, 0);
  for (const {vertices} of rangeGeometry()) {
    for (let i = 0; i < vertices.length; i += 6) {
      const p = [...vertices.subarray(i, i + 3)];
      for (let row = 0; row < 3; row++) assert.ok(Math.abs(clip(p, row)) < 1);
    }
  }
  assert.ok(clip(KEY_DIRECTION, 2) < clip([0, 0, 0], 2));
  for (const row of [0, 1]) assert.ok(Math.abs(clip(KEY_DIRECTION, row) - clip([0, 0, 0], row)) < 1e-7);
});
