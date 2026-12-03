// SPDX-License-Identifier: Apache-2.0
import {BoxVertexStream} from '../../vendor/vanillajs/modules/render-packing/index.js';
import {SOLIDS, TARGETS} from './index.js';

const box = (surface, center, size, color) => ({surface, center, size, color});

export function rangeBoxes() {
  const arena = SOLIDS.map(({id, box: {min, max}}, chart) => {
    const cover = id.startsWith('cover');
    const surface = id === 'floor' ? 'deck' : cover ? 'crate' : id === 'step' ? 'tread' : 'bulkhead';
    const color = id === 'floor' ? [.25, .31, .32] : cover ? [.48, .31, .18] : [.24, .36, .39];
    return {...box(surface, min.map((v, i) => (v + max[i]) / 2), max.map((v, i) => v - min[i]), color), chart};
  });
  for (let z = -22; z <= 6; z += 4) {
    arena.push(box('signal', [-8.45, 2.3, z], [.04, .13, 2.8], [.16, .8, .73]));
    arena.push(box('signal', [8.45, 2.3, z], [.04, .13, 2.8], [.16, .8, .73]));
    arena.push(box('paint', [0, .012, z], [1.4, .015, .045], [.7, .51, .24]));
  }
  for (let x = -7; x <= 7; x += 2) {
    arena.push(box('paint', [x, 3.9, -24.46], [.65, .12, .03], [.85, .59, .24]));
  }
  return [arena, ...TARGETS.map(([x, y, z]) => [
    box('target', [x, y + .7, z], [.7, 1.4, .7], [.55, .23, .09]),
    box('enamel', [x, y + 1.6, z], [.48, .4, .48], [.9, .57, .18]),
    box('signal', [x, y + 1.1, z + .356], [.39, .10, .012], [.12, .85, .78])
  ])];
}

export function rangeGeometry() {
  return rangeBoxes().map(boxes => {
    const stream = new BoxVertexStream(boxes.length);
    for (const {center, size, color} of boxes) stream.append(center, size, color);
    return {boxes, vertices: stream.view()};
  });
}

export function visibleMesh(world, index) {
  return index === 0 || world.state.actors[index].health > 0;
}
