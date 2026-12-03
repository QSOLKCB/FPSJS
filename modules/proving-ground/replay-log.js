// SPDX-License-Identifier: Apache-2.0
import {ProvingGround,MAX_TICKS,PIN,NEUTRAL,captureCommand} from './index.js';

export const REPLAY_CHUNK_TICKS=256;
// Each tick: two binary64 look deltas, eight signed byte controls.
// Cancellation is an idempotent marker at a tick boundary, not a tick.
const CONTROL_FIELDS=Object.freeze([0,1,4,5,6,7,8,9]);
// Reserved code outside the admitted control domain {-1, 0, 1}.
const NEGATIVE_ZERO=-128;

/** Own a command tape for a fresh ProvingGround. No per-tick retained JS
 * array; chunks grow only as needed. JSON arrays are materialised on export.
 * Only step/cancel through this owner while recording. */
export class ReplayLog {
  #world;#command=[...NEUTRAL];#stepping=false;#faulted=false;#chunks=[];#cancelled=new Uint8Array(MAX_TICKS+1);#ticks=0;#cancels=0;
  constructor(world){
    if(!(world instanceof ProvingGround)||world.tick!==0)throw new TypeError('fresh ProvingGround required');
    this.#world=world;
  }
  get ticks(){return this.#ticks;}
  get faulted(){return this.#faulted;}
  #check(){
    if(this.#faulted)throw new Error('faulted recording; restart required');
    if(this.#world.tick!==this.#ticks){this.#faulted=true;throw new Error('recording world advanced outside its tape');}
  }
  #idle(){this.#check();if(this.#stepping)throw new Error('reentrant recording operation');}
  step(command=NEUTRAL){
    this.#idle();
    this.#stepping=true;
    try{return this.#record(command);}finally{this.#stepping=false;}
  }
  #record(command){
    const captured=captureCommand(command,this.#command);
    this.#check();
    if(this.#world.complete)return false;
    const n=this.#ticks,chunkIndex=Math.floor(n/REPLAY_CHUNK_TICKS),slot=n%REPLAY_CHUNK_TICKS;
    // Prepare storage before authoritative mutation. Do not retain a chunk
    // for an invalid command unless a later accepted tick needs that slot.
    const chunk=this.#chunks[chunkIndex]??{
      look:new Float64Array(REPLAY_CHUNK_TICKS*2),
      controls:new Int8Array(REPLAY_CHUNK_TICKS*8)
    };
    // Once authoritative mutation begins, any failure can leave a partial
    // world even if its tick counter did not advance. Fail closed forever.
    try{
      if(!this.#world.step(captured))throw new Error('authoritative step refused after admission');
      this.#chunks[chunkIndex]=chunk;
      chunk.look[slot*2]=captured[2];chunk.look[slot*2+1]=captured[3];
      for(let i=0;i<8;i++){
        const value=captured[CONTROL_FIELDS[i]];
        chunk.controls[slot*8+i]=Object.is(value,-0)?NEGATIVE_ZERO:value;
      }
      this.#ticks++;
      this.#check();
      return true;
    }catch(e){this.#faulted=true;throw e;}
  }
  cancel(){
    this.#idle();this.#stepping=true;
    try{
      this.#world.cancel();this.#check();
      if(!this.#cancelled[this.#ticks]){this.#cancelled[this.#ticks]=1;this.#cancels++;}
    }catch(e){this.#faulted=true;throw e;}finally{this.#stepping=false;}
  }
  stats(){
    return {ticks:this.#ticks,cancellations:this.#cancels,chunks:this.#chunks.length,
      typedBytes:this.#cancelled.byteLength+
        this.#chunks.length*REPLAY_CHUNK_TICKS*24};
  }
  toEvents(){
    this.#idle();
    const events=new Array(this.#ticks+this.#cancels);let cursor=0;
    for(let n=0;n<=this.#ticks;n++){
      if(this.#cancelled[n])events[cursor++]=null;
      if(n===this.#ticks)break;
      const chunk=this.#chunks[Math.floor(n/REPLAY_CHUNK_TICKS)],slot=n%REPLAY_CHUNK_TICKS;
      const command=new Array(10);
      command[2]=chunk.look[slot*2];command[3]=chunk.look[slot*2+1];
      for(let i=0;i<8;i++){
        const value=chunk.controls[slot*8+i];
        command[CONTROL_FIELDS[i]]=value===NEGATIVE_ZERO?-0:value;
      }
      events[cursor++]=command;
    }
    return events;
  }
  serialize(){
    return JSON.stringify({format:this.#world.course.replayFormat,pin:PIN,events:this.toEvents(),result:this.#world.snapshot()});
  }
}
