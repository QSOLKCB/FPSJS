// SPDX-License-Identifier: Apache-2.0
import {Renderer} from '../../vendor/vanillajs/modules/render-webgl/index.js';
import {BoxVertexStream} from '../../vendor/vanillajs/modules/render-packing/index.js';
import {perspective,viewMatrix} from '../../vendor/vanillajs/modules/math/index.js';
import {GaussianPass} from '../radiance/pass.js';
import {compileScene} from './world.js';

const FOV=1.12;
export class HybridView {
  constructor(canvas,scene){
    this.renderer=new Renderer(canvas);
    try{
      this.pass=new GaussianPass(this.renderer);
      this.mesh=this.renderer.mesh([]);this.markers=this.renderer.mesh([]);
      this.setScene(scene);
    }catch(error){this.dispose();throw error;}
  }
  setScene(scene){
    const world=compileScene(scene),{origin,size,cell}=world.scene.grid;
    const stream=new BoxVertexStream(world.boxes.length+1);
    const width=size[0]*cell,depth=size[1]*cell;
    stream.append([origin[0]+width/2,-.06,origin[1]+depth/2],[width,.1,depth],[.14,.21,.24]);
    for(const b of world.boxes)stream.append(b.center,b.size,b.color);
    this.pass.setCloud(world.splats);
    this.renderer.update(this.mesh,stream.view());
    this.world=world;this.mask=-1;this.setRelays(0);
  }
  setRelays(mask){
    if(this.mask===mask)return;
    this.mask=mask;
    const {relays,exit}=this.world.scene,markers=new BoxVertexStream(2*(relays.length+1));
    relays.forEach(([x,z],i)=>{
      const active=Boolean(mask & (1<<i)),color=active?[.16,1,.64]:[1,.46,.17];
      markers.append([x,.06,z],[.72,.12,.72],color);markers.append([x,1.12,z],[.14,1.35,.14],color);
    });
    const [x,z]=exit,ready=mask===(1<<relays.length)-1,color=ready?[.18,1,.64]:[.55,.62,.69];
    markers.append([x,.035,z],[1.45,.07,1.45],color);
    markers.append([x,1.7,z],[.65,.10,.15],color);
    this.renderer.update(this.markers,markers.view());
  }
  draw(position,orientation,mode='hybrid',{markers=true}={}){
    if(!['mesh','splat','hybrid'].includes(mode))throw RangeError('unknown display mode');
    const r=this.renderer,{canvas}=r;
    r.begin(position,orientation,{fov:FOV,fog:.005});
    if(mode!=='splat'){r.draw(this.mesh);if(markers)r.draw(this.markers);}
    if(mode!=='mesh')this.pass.draw(viewMatrix(position,orientation),perspective(FOV,canvas.width/canvas.height),canvas.width,canvas.height);
  }
  dispose(){this.pass?.dispose();this.renderer.dispose();}
}
