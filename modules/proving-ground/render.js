// SPDX-License-Identifier: Apache-2.0
import {BloomComposite} from '../fx/composite.js';
import {ImpactMeshes} from '../fx/impacts.js';
import {RELAY_PAD} from '../intelligence/relay.js';
import {box} from './mesh.js';
import {Renderer} from '../../vendor/vanillajs/modules/render-webgl/index.js';
import {perspective,viewMatrix,multiplyMatrices} from '../../vendor/vanillajs/modules/math/index.js';
import {MaterialPass} from '../materials/pass.js';
import {BASIN_CHART_SIZE,CHART_SIZE} from '../lighting/index.js';
import {BASIN,RANGE,courseById} from './courses.js';
import {RangeEnvironment} from './environment.js';
import {arenaBoxes,packBoxes} from './scene.js';
import {ActorDisplay} from './actors.js';
import {IDENTITY,MeshAtlas,MeshPainter} from './mesh.js';
import {buildViewmodels,drawViewmodel} from './viewmodel.js';

export const RENDER_PROFILES=Object.freeze(['flat','material','baked','lit','shadow']);
const DEFAULT_VISUAL=Object.freeze({model:'press',detail:'auto',regions:false});

export class GroundView {
  constructor(canvas,profile='flat',courseId=RANGE.id) {
    this.course=courseById(courseId);
    this.canvas=canvas;
    const atlas=new MeshAtlas();
    this.environment=new RangeEnvironment(atlas,this.course);
    this.actors=new ActorDisplay(atlas);
    this.pad=atlas.part(out=>{
      const [x,z]=RELAY_PAD,color=[.93,.77,.23];
      box(out,x,.025,z,1.2,.014,.12,color);box(out,x,.026,z,.12,.014,1.2,color);
    },false,'paint');
    this.viewmodels=buildViewmodels(atlas);
    const structure=packBoxes(arenaBoxes(this.course));
    structure.chartSize=this.course===BASIN ? BASIN_CHART_SIZE : CHART_SIZE;
    this.geometry=[structure,{vertices:new Float32Array(atlas.vertices),parts:atlas.parts}];
    this.renderer=new Renderer(canvas);
    this.options={fog:.009,fov:1.15,resolution:1};
    this.disposed=false;
    this.rigAspect=0;
    try {
      this.staticMesh=this.renderer.mesh(this.geometry[0].vertices);
      this.painter=new MeshPainter(this.renderer,this.renderer.mesh(this.geometry[1].vertices).buffer);
      if (!this.staticMesh.buffer || !this.painter.buffer || this.renderer.gl.getError()!==this.renderer.gl.NO_ERROR)
        throw Error('WebGL scene buffer upload failed');
      this.staticCasters=[this.staticMesh];
      this.setProfile(profile);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  setProfile(profile) {
    if (this.disposed) throw Error('disposed view');
    if (!RENDER_PROFILES.includes(profile)) throw RangeError('unknown render profile');
    if (profile!=='flat') {
      if (!this.materials) this.materials=new MaterialPass(this.renderer,this.geometry,this.course.id);
      this.materials.prepare(profile);
    }
    this.profile=profile;
  }

  #drawActorShadows=(world,clip,uniform)=>{
    this.painter.camera(clip);
    this.painter.bind(uniform);
    this.actors.draw(this.painter,world,false,true);
  };

  draw(world,settings=DEFAULT_VISUAL,effects=null) {
    if (this.disposed) return;
    if (world.course!==this.course) throw Error('renderer course mismatch');
    const {gl}=this.renderer, pass=this.profile==='flat' ? null : this.materials;
    if(effects&&!this.impacts){
      this.impacts=new ImpactMeshes(this.renderer);
      try{this.bloom=new BloomComposite(gl);}catch{this.bloom=null;}
    }
    this.options.fog=effects ? .035 : .009;
    this.options.fov=world.view.fov;
    if (pass) {
      pass.begin(world,this.profile,this.staticCasters,this.#drawActorShadows,this.options.fog);
    } else {
      this.renderer.begin(world.origin,world.aim.orientation,this.options);
    }
    const composite=effects&&this.bloom?.begin();
    this.fxProfile=effects?(composite?'bloom':'direct'):'classic';
    if(pass){
      gl.bindTexture(gl.TEXTURE_2D,pass.texture);
      pass.draw(this.staticMesh,0);
      pass.bindGroup(1);
    } else {
      this.renderer.draw(this.staticMesh);
    }
    const aspect=this.canvas.width/this.canvas.height;
    const clip=multiplyMatrices(perspective(world.view.fov,aspect),viewMatrix(world.origin,world.aim.orientation));
    this.painter.camera(pass ? IDENTITY : clip);
    this.painter.bind(pass ? pass.active.model : this.renderer.vp);
    this.actors.draw(this.painter,world,settings.regions);
    if (pass) {
      pass.end();
      gl.useProgram(this.renderer.program);
      gl.uniform1f(this.renderer.fog,this.options.fog);
      this.painter.bind();
      this.painter.camera(clip);
    }
    if (this.lastWorld!==world) {
      for (const patch of this.environment.patches) patch.detailed=false;
      this.lastWorld=world;
    }
    this.environment.draw(this.painter,world.origin,settings.detail);

    if(world.encounter)this.painter.draw(this.pad);
    if(effects){
      gl.uniformMatrix4fv(this.renderer.vp,false,clip);
      this.impacts.draw(effects);
      this.painter.bind();
    }

    // Camera-space pass has its own depth and projection, even against a wall.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (aspect!==this.rigAspect) {
      this.rigAspect=aspect;
      this.rigClip=perspective(1.05,aspect,.04,4);
    }
    this.painter.camera(this.rigClip);
    drawViewmodel(this.painter,this.viewmodels,world,settings.model,aspect);
    if(composite)this.bloom.present(this.renderer);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed=true;
    this.bloom?.dispose();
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
