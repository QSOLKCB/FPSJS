// SPDX-License-Identifier: Apache-2.0
import {compileScene} from '../hybrid/world.js';
import {boundedJSON,LIMITS} from '../hybrid/scene.js';

export const RUN_FORMAT='fpsjs.signal-run.v1', MAX_TICKS=18000, RUN_BYTES=LIMITS.bytes+1024*1024;
function command(c){
  if(!Array.isArray(c)||c.length!==5)throw TypeError('expected five tick inputs');
  const row=[];
  for(let i=0;i<5;i++){
    const n=Object.getOwnPropertyDescriptor(c,i)?.value,limit=i===2||i===3?127:1;
    if(!Number.isInteger(n)||n < (i===4?0:-limit)||n>limit)throw RangeError('tick input outside its range');
    row.push(n);
  }
  return row;
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export class SignalMission {
  #world;#pos;#yaw;#pitch=0;#mask=0;#phase='running';#commands=[];
  constructor(scene){
    const world=compileScene(scene),s=world.scene,points=[s.spawn,...s.relays,s.exit];
    if(points.slice(1).some((p,i)=>!world.floor.route(points[i],p).length))throw Error('Unreachable mission landmark');
    this.#world=world;this.#pos=s.spawn.slice();this.#yaw=s.yaw;
  }
  get world(){return this.#world;}
  get ticks(){return this.#commands.length;}
  get phase(){return this.#phase;}
  get state(){return Object.freeze({ticks:this.ticks,position:Object.freeze([...this.#pos]),yaw:this.#yaw,pitch:this.#pitch,mask:this.#mask,phase:this.#phase});}
  step(input){
    if(this.#phase!=='running')throw Error('Mission has ended');
    const c=command(input),[side,forward,turn,pitch,use]=c;
    if(turn){
      const angle=this.#yaw+turn*.004;
      this.#yaw=Math.atan2(Math.sin(angle),Math.cos(angle));
    }
    this.#pitch=Math.max(-1.35,Math.min(1.35,this.#pitch+pitch*.004));
    if(side||forward){
      const rate=4.5/60/Math.hypot(side,forward),sin=Math.sin(this.#yaw),cos=Math.cos(this.#yaw);
      this.#pos=this.#world.floor.move(this.#pos,[(side*cos-forward*sin)*rate,(-side*sin-forward*cos)*rate]);
    }
    const {relays,exit}=this.#world.scene;
    if(use){
      const inReach=p=>distance(this.#pos,p)<=1.55&&this.#world.floor.clear(this.#pos,p);
      const next=relays.findIndex((p,i)=>!(this.#mask&(1<<i))&&inReach(p));
      if(next>=0)this.#mask|=1<<next;
      else if(this.#mask===(1<<relays.length)-1&&inReach(exit))this.#phase='extracted';
    }
    this.#commands.push(c);
    if(this.ticks===MAX_TICKS&&this.#phase==='running')this.#phase='timeout';
  }
  save(){return JSON.stringify({format:RUN_FORMAT,scene:this.#world.scene,commands:this.#commands,result:this.state});}
}
export function verifyRun(text){
  const run=boundedJSON(text,RUN_BYTES);
  if(!run||run.format!==RUN_FORMAT||Object.keys(run).length!==4||!Array.isArray(run.commands)||run.commands.length>MAX_TICKS)
    throw TypeError('Invalid Signal Station recording');
  if(!run.result||Object.keys(run.result).length!==6)throw TypeError('Invalid recorded result');
  const mission=new SignalMission(run.scene);
  for(const c of run.commands)mission.step(c);
  const state=mission.state,r=run.result;
  if(!Array.isArray(r.position)||r.position.length!==2||state.position.some((v,i)=>v!==r.position[i])||
    ['ticks','mask','yaw','pitch','phase'].some(k=>state[k]!==r[k]))throw Error('Replay result differs from recorded state');
  return state;
}
