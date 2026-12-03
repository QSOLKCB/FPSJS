// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {SURFACES, TILE_SIZE, createSurfaceAtlas} from '../modules/materials/index.js';
import {surfaceVertices} from '../modules/materials/pass.js';
import {rangeGeometry} from '../modules/proving-ground/scene.js';

test('all eight original surface tiles are distinct, opaque and repeatable', () => {
  const atlas = createSurfaceAtlas();
  assert.deepEqual(atlas, createSurfaceAtlas());
  assert.equal(atlas.width, TILE_SIZE * 8);
  const signatures = new Set();
  for (const {tile} of Object.values(SURFACES)) {
    const values = [];
    for (let y = 0; y < TILE_SIZE; y++) for (let x = 0; x < TILE_SIZE; x++) {
      const i = (y * atlas.width + tile * TILE_SIZE + x) * 4;
      assert.equal(atlas.pixels[i + 3], 255);
      values.push(atlas.pixels[i]);
    }
    assert.ok(new Set(values).size > 1);
    signatures.add(values.join(','));
  }
  assert.equal(signatures.size, 8);
});

test('every face receives finite two-dimensional metre-scaled UVs and a constant tile', () => {
  for (const group of rangeGeometry()) {
    const data = surfaceVertices(group);
    assert.equal(data.length, group.vertices.length / 2);
    for (const [b, {surface, size}] of group.boxes.entries()) {
      const {tile, repeats} = SURFACES[surface];
      for (let face = 0; face < 6; face++) {
        const us = [], vs = [];
        for (let k = 0; k < 6; k++) {
          const i = ((b * 6 + face) * 6 + k) * 3;
          us.push(data[i]); vs.push(data[i + 1]);
          assert.equal(data[i + 2], tile);
        }
        const axis = face >> 1;
        assert.ok(Math.abs(Math.max(...us) - Math.min(...us) - size[axis === 0 ? 2 : 0] * repeats) < .00001);
        assert.ok(Math.abs(Math.max(...vs) - Math.min(...vs) - size[axis === 1 ? 2 : 1] * repeats) < .00001);
      }
    }
  }
});
