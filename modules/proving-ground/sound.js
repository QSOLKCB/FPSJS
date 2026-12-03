// SPDX-License-Identifier: Apache-2.0
import {Footsteps,WALKWAY} from '../acoustic/footsteps.js';
import {SpatialMixer} from '../acoustic/mixer.js';

export class RangeSound {
  constructor(report){
    this.report=report;this.steps=new Footsteps();
    this.generation=0;this.active=false;this.disposed=false;
  }
  // Called directly by a Play gesture, including while pointer lock is pending.
  async start(){
    if(this.disposed)return;
    const token=++this.generation;
    try{
      const Context=globalThis.AudioContext??globalThis.webkitAudioContext;
      this.context??=new Context();
      this.mixer??=new SpatialMixer(this.context);
      await this.context.resume();
      if(token!==this.generation)return;
      this.mixer.activate();this.steps.reset();this.active=true;this.report('on');
    }catch{
      if(token===this.generation){this.pause();this.report('unavailable');}
    }
  }
  tick(world){
    if(!this.active||this.context.state!=='running')return;
    try{
      this.mixer.listen(world.origin,world.aim);
      const foot=this.steps.sample(world.player,world.course.solids,world.course.id==='range'?WALKWAY:null);
      if(foot)this.mixer.play(foot,world.player.position);
      for(const event of world.events){
        if(event.type==='shot')this.mixer.play('shot',event.origin);
        if(event.type==='impact')this.mixer.play('impact',event.point);
        if(event.type==='relay')this.mixer.play('relay',event.point);
      }
    }catch{this.pause();this.report('unavailable');}
  }
  pause(){
    this.generation++;this.active=false;this.mixer?.silence();
    if(this.context&&this.context.state!=='closed')this.context.suspend().catch(()=>{});
    this.report('off');
  }
  dispose(){
    this.pause();this.disposed=true;this.mixer?.dispose();
    this.context?.close().catch(()=>{});
  }
}
