// SPDX-License-Identifier: Apache-2.0
import {Renderer} from '../../vendor/vanillajs/modules/render-webgl/index.js';
import {BoxVertexStream} from '../../vendor/vanillajs/modules/render-packing/index.js';
import {SOLIDS,TARGETS} from './index.js';
import {ImpactMeshes} from '../fx/impacts.js';
import {BloomComposite} from '../fx/composite.js';
import {WALKWAY} from '../acoustic/footsteps.js';
import {RELAY_PAD} from '../intelligence/relay.js';

const idleLamp=[.12,1.22,1.05],relayLamp=[2,1.65,.38];
function targetGeometry(stream,x,y,z,signalling){
  stream.reset();
  stream.appendXYZRGB(x,y+.7,z,.7,1.4,.7,.55,.23,.09);
  stream.appendXYZRGB(x,y+1.6,z,.48,.4,.48,.9,.57,.18);
  const lamp=signalling?relayLamp:idleLamp;
  stream.appendXYZRGB(x,y+1.1,z+.356,.39,.10,.012,lamp[0],lamp[1],lamp[2]);
  return stream.view();
}

// Static geometry is retained. Moving targets stream into their original buffers.
export class GroundView{
  constructor(canvas){
    this.renderer=new Renderer(canvas);this.canvas=canvas;
    const stream=new BoxVertexStream(256);
    for(const {id,box:{min,max}} of SOLIDS){
      const c=id==='floor'?[.25,.31,.32]:id.startsWith('cover')||id==='step'?[.48,.31,.18]:[.24,.36,.39];
      stream.append(min.map((v,i)=>(v+max[i])/2),max.map((v,i)=>v-min[i]),c);
    }
    // Original non-solid decorative bands and floor markings.
    stream.appendXYZRGB((WALKWAY.left+WALKWAY.right)/2,.002,(WALKWAY.near+WALKWAY.far)/2,
      WALKWAY.right-WALKWAY.left,.004,WALKWAY.near-WALKWAY.far,.31,.42,.46);
    for(let z=-22;z<=6;z+=4){
      stream.appendXYZRGB(-8.45,2.3,z,.04,.13,2.8,.16,.8,.73);
      stream.appendXYZRGB(8.45,2.3,z,.04,.13,2.8,.16,.8,.73);
      stream.appendXYZRGB(0,.012,z,1.4,.015,.045,.7,.51,.24);
    }
    for(let x=-7;x<=7;x+=2)stream.appendXYZRGB(x,3.9,-24.46,.65,.12,.03,.85,.59,.24);
    this.staticMesh=this.renderer.mesh(stream.view());
    this.targetStream=new BoxVertexStream(3);
    this.targets=TARGETS.map(([x,y,z],i)=>({id:'target-'+i,x,y,z,signalling:false,
      mesh:this.renderer.mesh(targetGeometry(this.targetStream,x,y,z,false))}));
    this.options={fog:.009,fov:1.15,resolution:1};this.disposed=false;
  }
  draw(world,effects=null){
    if(this.disposed)return;
    if(effects&&!this.impacts){
      this.impacts=new ImpactMeshes(this.renderer);
      try{this.bloom=new BloomComposite(this.renderer.gl);}
      catch{this.bloom=null;} // Direct rendering still supports fog and impacts.
    }
    this.options.fog=effects ? .035 : .009;
    this.options.fov=world.view.fov;
    this.renderer.begin(world.origin,world.aim.orientation,this.options);
    const composite=effects&&this.bloom?.begin();
    this.fxProfile=effects?(composite?'bloom':'direct'):'classic';
    this.renderer.draw(this.staticMesh);
    if(world.encounter){
      if(!this.pad){
        const [x,z]=RELAY_PAD,stream=new BoxVertexStream(2);
        stream.appendXYZRGB(x,.025,z,1.2,.014,.12,.93,.77,.23);
        stream.appendXYZRGB(x,.026,z,.12,.014,1.2,.93,.77,.23);
        this.pad=this.renderer.mesh(stream.view());
      }
      this.renderer.draw(this.pad);
    }
    for(const target of this.targets){
      const actor=world.state.actors.find(a=>a.id===target.id);
      if(!actor||actor.health<=0)continue;
      const [x,y,z]=actor.position,signalling=world.encounter?.active===actor.id;
      if(target.x!==x||target.y!==y||target.z!==z||target.signalling!==signalling){
        this.renderer.update(target.mesh,targetGeometry(this.targetStream,x,y,z,signalling));
        target.x=x;target.y=y;target.z=z;target.signalling=signalling;
      }
      this.renderer.draw(target.mesh);
    }
    if(effects)this.impacts.draw(effects);
    if(composite)this.bloom.present(this.renderer);
  }
  dispose(){if(!this.disposed){this.disposed=true;this.bloom?.dispose();this.renderer.dispose();}}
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
