// SPDX-License-Identifier: Apache-2.0
// Original range surfaces. UV units are repeats per metre of face geometry.
export const TILE_SIZE = 32;
export const SURFACES = Object.freeze({
  deck: Object.freeze({tile: 0, repeats: 1}),
  bulkhead: Object.freeze({tile: 1, repeats: .5}),
  crate: Object.freeze({tile: 2, repeats: .8}),
  tread: Object.freeze({tile: 3, repeats: 2}),
  target: Object.freeze({tile: 4, repeats: 1.5}),
  enamel: Object.freeze({tile: 5, repeats: 1}),
  signal: Object.freeze({tile: 6, repeats: 2}),
  paint: Object.freeze({tile: 7, repeats: 2})
});

// Eight 32px tiles in one row. The shader addresses texel centres so a
// repeated tile never borrows a neighbour, even on a negative UV seam.
export function createSurfaceAtlas() {
  const width = TILE_SIZE * 8;
  const pixels = new Uint8Array(width * TILE_SIZE * 4);
  for (const surface of Object.values(SURFACES)) {
    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        const grain = ((x * 19 + y * 41 + x * y * 3) % 11) - 5;
        const seam = x === 0 || y === 0;
        const rivet = (x % 24 === 3 || x % 24 === 4) && (y % 24 === 3 || y % 24 === 4);
        let value;
        switch (surface.tile) {
          case 0: value = seam ? 88 : ((x + 4 * (y >> 3)) % 16 < 9 && y % 8 < 3) ? 108 : 223; break;
          case 1: value = seam ? 80 : rivet ? 250 : y === 5 || y === 26 ? 150 : 223; break;
          case 2: value = seam ? 88 : rivet || Math.abs(x - y) < 2 || Math.abs(x + y - 31) < 2 ? 241 : 165; break;
          case 3: value = (x + y) % 12 < 5 ? 115 : 235; break;
          case 4: value = Math.floor(Math.hypot(x - 15.5, y - 15.5) / 4) % 2 ? 154 : 246; break;
          case 5: value = seam ? 125 : rivet ? 250 : 226; break;
          case 6: value = y % 8 === 0 ? 183 : 249; break;
          case 7: value = (x + y * 3) % 23 < 2 ? 144 : 245; break;
        }
        const i = 4 * (y * width + surface.tile * TILE_SIZE + x);
        pixels[i] = pixels[i + 1] = pixels[i + 2] = value + grain;
        pixels[i + 3] = 255;
      }
    }
  }
  return {width, height: TILE_SIZE, pixels};
}
