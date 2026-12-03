// SPDX-License-Identifier: Apache-2.0
import {createCharacter,characterConfig,stepCharacter} from '../../vendor/vanillajs/modules/character/index.js';
import {aabb} from '../../vendor/vanillajs/modules/collision/index.js';
import {Combat3D} from '../../vendor/vanillajs/modules/combat3d/index.js';
import {WeaponFeel,WEAPON_FEEL_FORMAT} from '../../vendor/vanillajs/modules/weapon-feel/index.js';
import {RelayEncounter} from '../intelligence/relay.js';

export const TICK=1/60, MAX_TICKS=36000, PIN='9d95d74b355ec17add32db0b55f0f71130f9c004';
export const TARGETS=Object.freeze([[0,0,-9],[-4,0,-15],[4,0,-19]].map(Object.freeze));
const solid=(id,min,max)=>({id,box:aabb(min,max),material:'stone'});
export const SOLIDS=Object.freeze([
  solid('floor',[-9,-1,-25],[9,0,8]),solid('north',[-9,0,-25],[9,6,-24.5]),
  solid('west',[-9,0,-25],[-8.5,5,8]),solid('east',[8.5,0,-25],[9,5,8]),
  solid('south',[-9,0,7.5],[9,5,8]),solid('cover-west',[-5,0,-5],[-2.4,1.25,-3]),
  solid('cover-east',[2.4,0,-8],[5,1.25,-6]),solid('step',[-7,0,1],[-5,.25,3]),
  solid('overhang',[5,1.3,0],[8,1.65,4])
].map(s=>Object.freeze({...s,box:Object.freeze({min:Object.freeze(s.box.min),max:Object.freeze(s.box.max)})})));
const BOXES=SOLIDS.map(s=>s.box),CONFIG=characterConfig();
const recipe={format:WEAPON_FEEL_FORMAT,version:1,seed:271828,profiles:[{
  id:'forge',label:'Forge / precision',weapon:{id:'forge',archetype:'precision',damage:40,headMultiplier:1.5,range:60,falloff:.9,spread:0,recoil:.07,interval:.24,reload:1,magazine:8,reserve:48,speed:30,radius:0,penetration:0},
  view:{hipFov:1.15,adsFov:.65,adsSeconds:.15,sensitivity:1,adsSensitivity:1,recoilReturn:.12,flashSeconds:.06,effects:true},
  handling:{triggerBuffer:.12,switchSeconds:.18,spreadKick:0,spreadRecovery:.06}
}]};
// Tick tape: [strafe, forward(z), yawDelta, pitchDelta, jump, crouch, sprint, fireEdge, reload, ads].
// Cancellation is an explicit zero-tick event, not a synthetic simulation step.
export const NEUTRAL=Object.freeze([0,0,0,0,0,0,0,0,0,0]);
const valid=(v,i)=>Number.isFinite(v)&&(i<2?Number.isInteger(v)&&Math.abs(v)<=1:i<4?Math.abs(v)<=Math.PI:v===0||v===1);
function commandDescriptors(c){
  if(!Array.isArray(c)||Object.getPrototypeOf(c)!==Array.prototype)throw new TypeError('invalid tick command');
  // Inspect the reported keys once, before descriptors can omit phantom keys.
  const keys=Reflect.ownKeys(c);
  if(keys.length!==11||!keys.includes('length'))throw new TypeError('invalid tick command');
  for(let i=0;i<10;i++)if(!keys.includes(String(i)))throw new TypeError('invalid tick command');
  const length=Object.getOwnPropertyDescriptor(c,'length');
  if(!length||!Object.hasOwn(length,'value')||length.value!==10)throw new TypeError('invalid tick command');
  const d=new Array(10);
  for(let i=0;i<10;i++){
    const field=Object.getOwnPropertyDescriptor(c,String(i));
    if(!field||!Object.hasOwn(field,'value')||!valid(field.value,i))throw new TypeError('invalid tick command');
    d[i]=field;
  }
  return d;
}
export function validateCommand(c){commandDescriptors(c);return c;}
// Capture only validated own data values, never invoke caller getters.
export function captureCommand(c,out){
  const d=commandDescriptors(c);
  for(let i=0;i<10;i++)out[i]=d[i].value;
  return out;
}
export class ProvingGround{
  #timerInput;#feelInput;#command=[...NEUTRAL];
  constructor(drill='range'){
    if(drill!=='range'&&drill!=='relay')throw new RangeError('unknown range drill');
    this.encounter=drill==='relay'?new RelayEncounter(SOLIDS,TARGETS):null;
    this.player=createCharacter({position:[0,0,3]});this.feel=new WeaponFeel(recipe);
    this.combat=new Combat3D({actors:[{id:'player',team:0,position:[0,0,3],health:100,armour:0},...TARGETS.map((position,i)=>({id:'target-'+i,team:1,position:[...position],health:100,armour:0}))],weapons:recipe.profiles.map(p=>p.weapon),solids:SOLIDS});
    this.tick=0;this.shots=0;this.hits=0;this.remaining=TARGETS.length;this.state=this.combat.snapshot();
    this.origin=[0,1.62,3];this.move=[0,0];this.motion={move:this.move,jump:false,crouch:false,sprint:false};
    this.pose={id:'player',position:this.player.position,height:1.8};
    this.poses=[this.pose,...(this.encounter?.poses??[])];this.commands=[null];
    // Owned scratch records are never published as snapshots.
    this.#timerInput={ammo:0,reserve:0,magazineSize:0,cooldown:0,reloadRemaining:0,phase:'ready'};
    this.#feelInput={actor:'player',origin:this.origin,timer:this.#timerInput,reload:false};
    this.events=[]; // Last accepted Combat3D tick, for presentation consumers.
    this.summary={shot:false,hit:false,damage:0,reloading:false};this.aim=this.feel.aim();this.view=this.feel.presentation();
  }
  // Actor rows are sorted; additional actors may precede the player.
  #playerTimer(){return this.state.weapons.find(w=>w.actor==='player').timers[0];}
  timer(){return this.#copyTimer({});}
  #copyTimer(out){
    const t=this.#playerTimer();
    out.ammo=t.ammo;out.reserve=t.reserve;out.magazineSize=t.magazineSize;
    out.cooldown=t.cooldown;out.reloadRemaining=t.reloadRemaining;out.phase=t.phase;
    return out;
  }
  get complete(){return this.remaining===0||this.tick>=MAX_TICKS;}
  get replayFormat(){return this.encounter?RELAY_REPLAY_FORMAT:REPLAY_FORMAT;}
  cancel(){this.feel.cancel();this.combat.cancelTriggers();this.state=this.combat.snapshot();this.view=this.feel.presentation();}
  step(command=NEUTRAL){
    const c=captureCommand(command,this.#command);if(this.complete)return false;
    if(c[2]||c[3])this.feel.addLook(c[2],c[3]);this.feel.consumeLook();
    this.aim=this.feel.aim();this.player.yaw=this.aim.yaw;this.player.pitch=this.aim.pitch;
    this.move[0]=c[0];this.move[1]=c[1];this.motion.jump=!!c[4];this.motion.crouch=!!c[5];this.motion.sprint=!!c[6];
    stepCharacter(this.player,this.motion,TICK,CONFIG,BOXES);
    this.pose.position=this.player.position;this.pose.height=this.player.halfExtents[1]*2;
    this.encounter?.step(this.tick,this.player.position);
    this.combat.setPoses(this.poses);
    this.origin[0]=this.player.position[0];this.origin[1]=this.player.position[1]+this.player.eyeHeight;this.origin[2]=this.player.position[2];
    this.feel.setADS(!!c[9]);if(c[7])this.feel.trigger();
    this.#copyTimer(this.#timerInput);this.#feelInput.reload=!!c[8];
    this.commands[0]=this.feel.step(this.#feelInput);
    const events=this.combat.step(this.commands);this.events=events;this.state=this.combat.snapshot();
    if(this.encounter){
      this.encounter.observe(events,this.tick);
      if(this.encounter.pulse)events.push(this.encounter.pulse);
    }
    const s=this.summary;s.shot=false;s.hit=false;s.damage=0;s.reloading=this.#playerTimer().reloadRemaining>0;
    for(const e of events){if(e.source!=='player')continue;if(e.type==='shot'){s.shot=true;this.shots++;}if(e.type==='damage'){s.hit=true;this.hits++;}}
    this.feel.confirm(s);this.view=this.feel.presentation();
    this.remaining=0;for(const a of this.state.actors)if(a.id!=='player'&&a.health>0)this.remaining++;
    this.tick++;return true;
  }
  snapshot(){
    const result={tick:this.tick,shots:this.shots,hits:this.hits,remaining:this.remaining,player:structuredClone(this.player),combat:structuredClone(this.state),aim:this.feel.aim(),view:this.feel.presentation()};
    if(this.encounter)result.encounter=this.encounter.snapshot();
    return result;
  }
}
export const REPLAY_FORMAT='fpsjs.proving-ground.v1';
export const RELAY_REPLAY_FORMAT='fpsjs.relay-drill.v1';
export const MAX_EVENTS=MAX_TICKS*2+1, MAX_REPLAY_BYTES=12*1024*1024;
// Compare JSON values, not object member insertion order. Recursion follows
// the bounded trusted snapshot, not the shape/depth of untrusted input.
function sameJSON(expected,actual){
  if(expected===actual)return true;
  if(expected===null||actual===null||typeof expected!=='object'||typeof actual!=='object')return false;
  if(Array.isArray(expected)!==Array.isArray(actual))return false;
  if(Array.isArray(expected)&&expected.length!==actual.length)return false;
  const keys=Object.keys(expected);
  return keys.length===Object.keys(actual).length&&keys.every(k=>Object.hasOwn(actual,k)&&sameJSON(expected[k],actual[k]));
}
export function verifyReplay(source){
  if(typeof source!=='string'||source.length>MAX_REPLAY_BYTES||new TextEncoder().encode(source).length>MAX_REPLAY_BYTES)throw new RangeError('replay size');
  const tape=JSON.parse(source);
  if(!tape||Object.getPrototypeOf(tape)!==Object.prototype||Object.keys(tape).length!==4||!['events','format','pin','result'].every(k=>Object.hasOwn(tape,k))||![REPLAY_FORMAT,RELAY_REPLAY_FORMAT].includes(tape.format)||tape.pin!==PIN||!Array.isArray(tape.events)||tape.events.length>MAX_EVENTS)throw new TypeError('replay header');
  const world=new ProvingGround(tape.format===RELAY_REPLAY_FORMAT?'relay':'range');let cancelled=false;
  for(const e of tape.events){if(e===null){if(cancelled)throw new TypeError('duplicate cancellation');world.cancel();cancelled=true;}else{if(!world.step(e))throw new RangeError('ticks after completion');cancelled=false;}}
  const actual=world.snapshot();if(!sameJSON(actual,tape.result))throw new Error('replay result mismatch');
  return actual;
}
