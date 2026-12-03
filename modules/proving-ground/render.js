// SPDX-License-Identifier: Apache-2.0
import {Renderer} from '../../vendor/vanillajs/modules/render-webgl/index.js';
import {MaterialPass} from '../materials/pass.js';
import {rangeGeometry, visibleMesh} from './scene.js';

export const RENDER_PROFILES = Object.freeze(['flat', 'material', 'baked', 'lit', 'shadow']);

export class GroundView {
  constructor(canvas, profile = 'flat') {
    this.canvas = canvas;
    this.geometry = rangeGeometry();
    this.renderer = new Renderer(canvas);
    this.options = {fog: .009, resolution: 1, fov: 1.15};
    this.disposed = false;
    try {
      this.meshes = this.geometry.map(group => this.renderer.mesh(group.vertices));
      this.setProfile(profile);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  setProfile(profile) {
    if (this.disposed) throw Error('disposed view');
    if (!RENDER_PROFILES.includes(profile)) throw RangeError('unknown render profile');
    if (profile !== 'flat') {
      if (!this.materials) this.materials = new MaterialPass(this.renderer, this.geometry);
      this.materials.prepare(profile);
    }
    this.profile = profile;
  }

  draw(world) {
    if (this.disposed) return;
    const pass = this.profile === 'flat' ? null : this.materials;
    if (pass) {
      pass.begin(world, this.profile, this.meshes);
    } else {
      this.options.fov = world.view.fov;
      this.renderer.begin(world.origin, world.aim.orientation, this.options);
    }
    // Mesh 0 is the arena. The following mesh IDs follow the stable actor order.
    for (let i = 0; i < this.meshes.length; i++) {
      if (!visibleMesh(world, i)) continue;
      if (pass) pass.draw(this.meshes[i], i);
      else this.renderer.draw(this.meshes[i]);
    }
    if (pass) pass.end();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.materials?.dispose();
    this.renderer.dispose();
  }
}
export class FrameSamples{
  constructor(capacity=240){if(!Number.isSafeInteger(capacity)||capacity<1||capacity>4096)throw new RangeError('capacity');this.data=new Float64Array(capacity);this.scratch=new Float64Array(capacity);this.count=0;this.next=0;}
  add(ms){if(!Number.isFinite(ms)||ms<0)return;this.data[this.next]=ms;this.next=(this.next+1)%this.data.length;this.count=Math.min(this.count+1,this.data.length);}
  clear(){this.count=0;this.next=0;}
  // Sort a retained scratch buffer, never mutate the live ring. A short
  // typed view is needed only before the ring fills.
  p95(){if(!this.count)return 0;for(let i=0;i<this.count;i++)this.scratch[i]=this.data[i];
    const s=this.count===this.data.length?this.scratch:this.scratch.subarray(0,this.count);
    s.sort();return s[Math.ceil(.95*s.length)-1];}
}

// One-decimal numeric display key. At a rounded half, recover the
// product rounding error (8*x and 2*x are exact). For enormous values
// use the original number; real RAF intervals are far smaller.
export function frameDisplayKey(ms){
  const scaled=ms*10;
  if(scaled>=2**48)return ms;
  let tenths=Math.round(scaled);
  if(scaled%1===.5&&scaled-ms*8>ms*2)tenths--;
  return tenths/10;
}
