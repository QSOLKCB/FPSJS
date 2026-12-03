// SPDX-License-Identifier: Apache-2.0
import {boxVertices} from '../../vendor/vanillajs/modules/render-webgl/index.js';

// One interleaved XYZ/RGB buffer. Parts are immutable draw ranges in vertices.
export class MeshAtlas {
  constructor() { this.vertices = []; this.parts = []; }

  part(build, lines = false, surface = null) {
    const first = this.vertices.length / 6;
    build(this.vertices);
    const count = this.vertices.length / 6 - first;
    if (!count || count % (lines ? 2 : 3)) throw new Error('incomplete mesh primitive');
    const part=Object.freeze({first,count,lines,surface});
    this.parts.push(part);
    return part;
  }
}

export function box(out, x, y, z, width, height, depth, color) {
  boxVertices([x,y,z], [width,height,depth], color, out);
}

export function triangle(out, a, b, c, color) {
  out.push(...a, ...color, ...b, ...color, ...c, ...color);
}

const rim = [[-.62,-1],[.62,-1],[1,-.62],[1,.62],[.62,1],[-.62,1],[-1,.62],[-1,-.62]];
const shades = [.59,.71,.85,1,.96,.84,.71,.63];

// A bevelled shell lofted through octagonal sections. Each station gives
// distance along the axis and the two half-widths at that cross section.
export function shell(out, axis, x, y, z, stations, color) {
  const rings = stations.map(([d,a,b]) => rim.map(([u,v]) => axis === 'y'
    ? [x+u*a,y+d,z+v*b] : [x+u*a,y+v*b,z+d]));
  for (let i=1; i<rings.length; i++) {
    for (let j=0; j<rim.length; j++) {
      const k=(j+1)%rim.length, tint=color.map(value => value*shades[j]);
      triangle(out,rings[i-1][j],rings[i-1][k],rings[i][k],tint);
      triangle(out,rings[i-1][j],rings[i][k],rings[i][j],tint);
    }
  }
  for (const ring of [rings[0],rings[rings.length-1]]) {
    for (let i=1; i<ring.length-1; i++) triangle(out,ring[0],ring[i],ring[i+1],color);
  }
}

// Clip-from-local matrices on a small retained stack. Compose the basis
// directly into the next slot (translation, Y/X/Z rotations, then scale).
export class MeshPainter {
  constructor(renderer, buffer) {
    this.renderer=renderer;
    this.buffer=buffer;
    this.frames=Array.from({length:8}, () => new Float32Array(16));
    this.depth=0;
  }

  bind(uniform=this.renderer.vp) {
    this.uniform=uniform;
    const {gl,position,color}=this.renderer;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position,3,gl.FLOAT,false,24,0);
    gl.enableVertexAttribArray(color);
    gl.vertexAttribPointer(color,3,gl.FLOAT,false,24,12);
  }

  camera(clip) {
    this.depth=0;
    this.frames[0].set(clip);
  }

  push(x, y, z, pitch=0, yaw=0, roll=0, sx=1, sy=1, sz=1) {
    const parent=this.frames[this.depth], out=this.frames[++this.depth];
    const cx=Math.cos(pitch), ax=Math.sin(pitch), cy=Math.cos(yaw), ay=Math.sin(yaw);
    const cz=Math.cos(roll), az=Math.sin(roll);
    for (let r=0; r<4; r++) {
      const a=parent[r], b=parent[r+4], c=parent[r+8];
      const right=a*cy-c*ay, back=a*ay+c*cy;
      const up=b*cx+back*ax;
      out[r]=(right*cz+up*az)*sx;
      out[r+4]=(up*cz-right*az)*sy;
      out[r+8]=(back*cx-b*ax)*sz;
      out[r+12]=a*x+b*y+c*z+parent[r+12];
    }
  }

  pop() { this.depth--; }

  draw(part) {
    const {gl}=this.renderer;
    gl.uniformMatrix4fv(this.uniform,false,this.frames[this.depth]);
    gl.drawArrays(part.lines ? gl.LINES : gl.TRIANGLES,part.first,part.count);
  }
}
