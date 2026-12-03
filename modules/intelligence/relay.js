// SPDX-License-Identifier: Apache-2.0
import {NavigationGrid,findPath} from '../../vendor/vanillajs/modules/navigation/index.js';

export const RELAY_PAD=Object.freeze([0,-13]);
export const RELAY_LIMITS=Object.freeze({
  actors:3,responders:1,decisionInterval:6,maxExpanded:96,
  signalTicks:90,responseTicks:480,cooldownTicks:120
});
const routes=[
  [[-6,-2],[2,-12]], [[-6,-20],[-2,-9]], [[6,-13],[2,-21]]
];
const at=(position,[x,z])=>position[0]===x&&position[2]===z;

// One-metre cells centred at integral X/Z. Reject any cell whose entire
// footprint, expanded by the upright drone hull, could intersect a solid.
// This also clears the swept corridor between adjacent walkable centres.
function arenaGrid(solids){
  const origin=[-8.5,-24.5],width=17,height=32,margin=.5+.35,blocked=[];
  for(let z=0;z<height;z++)for(let x=0;x<width;x++){
    const cx=origin[0]+x+.5,cz=origin[1]+z+.5;
    if(solids.some(({box:{min,max}})=>max[1]>0&&min[1]<1.8&&
      cx+margin>min[0]&&cx-margin<max[0]&&cz+margin>min[2]&&cz-margin<max[2]))blocked.push([x,z]);
  }
  return new NavigationGrid({origin,width,height,blocked});
}

function finishSegment(agent){
  // A policy change between cell centres must finish the current cardinal
  // segment before replanning. Cutting straight to the new path could clip a corner.
  const [x,,z]=agent.pose.position,next=agent.path[agent.cursor];
  agent.path=next&&(!Number.isInteger(x)||!Number.isInteger(z))?[next]:[];
  agent.cursor=0;
}

export class RelayEncounter {
  constructor(solids,spawns){
    if(!Array.isArray(solids)||solids.length>256)throw new RangeError('relay arena solid limit');
    if(!Array.isArray(spawns)||spawns.length!==RELAY_LIMITS.actors)throw new RangeError('relay drill needs three drones');
    this.grid=arenaGrid(solids);
    for(const spawn of spawns){
      if(!Array.isArray(spawn)||spawn.length!==3||spawn[1]!==0||
        !Number.isInteger(spawn[0])||!Number.isInteger(spawn[2]))throw new RangeError('invalid drone spawn');
      const cell=this.grid.worldToCell([spawn[0],spawn[2]]);
      if(!cell||!this.grid.walkable(cell))throw new RangeError('blocked drone spawn');
    }
    this.agents=spawns.map((spawn,i)=>({
      pose:{id:'target-'+i,position:[...spawn],height:1.8},
      mode:'patrol',waypoint:0,deadline:0,path:[],cursor:0
    }));
    this.poses=this.agents.map(a=>a.pose);
    this.active=null;this.nextAdmission=0;this.signalUntil=0;this.deliveries=0;
    this.pulse=null;this.expanded=0;
  }
  #release(agent,tick){
    this.active=null;
    this.nextAdmission=tick+RELAY_LIMITS.cooldownTicks;
    agent.mode='cooldown';agent.deadline=this.nextAdmission;
    finishSegment(agent);
  }
  #decide(index,tick,player){
    const agent=this.agents[index],position=agent.pose.position;
    if(agent.mode==='offline')return;
    if(agent.mode==='cooldown'){
      if(tick<agent.deadline)return;
      agent.mode='patrol';
    }
    const nearby=Math.hypot(position[0]-player[0],position[2]-player[2])<=6;
    if(agent.mode==='patrol'&&this.active===null&&tick>=this.nextAdmission&&(nearby||tick<this.signalUntil)){
      this.active=agent.pose.id;agent.mode='relay';agent.deadline=tick+RELAY_LIMITS.responseTicks;
      finishSegment(agent);
    }
    if(agent.cursor<agent.path.length)return;
    const goal=agent.mode==='relay'?RELAY_PAD:routes[index][agent.waypoint];
    if(at(position,goal)){
      if(agent.mode==='relay'){
        this.deliveries++;this.pulse={type:'relay',source:agent.pose.id,point:[position[0],1,position[2]]};
        this.#release(agent,tick);
      }else{agent.waypoint=(agent.waypoint+1)%routes[index].length;}
      return;
    }
    const from=this.grid.worldToCell([position[0],position[2]]),to=this.grid.worldToCell(goal);
    const result=findPath(this.grid,from,to,{maxExpanded:RELAY_LIMITS.maxExpanded});
    this.expanded=result.expanded;
    agent.cursor=0;
    agent.path=result.status==='found'?result.path.slice(1).map(c=>this.grid.cellCenter(c)):[];
  }
  step(tick,player){
    this.expanded=0;this.pulse=null;
    if(this.active!==null){
      const responder=this.agents.find(a=>a.pose.id===this.active);
      if(tick>=responder.deadline)this.#release(responder,tick);
    }
    const interval=RELAY_LIMITS.decisionInterval;
    if(tick%interval===0)this.#decide((tick/interval)%this.agents.length,tick,player);
    for(const agent of this.agents){
      const next=agent.path[agent.cursor];
      if(!next||agent.mode==='offline')continue;
      const p=agent.pose.position,speed=agent.mode==='relay'?1/16:1/32;
      // Binary fractions and axis-aligned segments land exactly at cell centres.
      const axis=p[0]===next[0]?2:0,delta=next[axis===0?0:1]-p[axis];
      p[axis]+=Math.sign(delta)*Math.min(speed,Math.abs(delta));
      if(at(p,next))agent.cursor++;
    }
  }
  observe(events,tick){
    for(const event of events){
      if(event.type==='shot'&&event.source==='player')this.signalUntil=tick+1+RELAY_LIMITS.signalTicks;
      if(event.type!=='death')continue;
      const agent=this.agents.find(a=>a.pose.id===event.target);
      if(!agent)continue;
      if(this.active===agent.pose.id)this.#release(agent,tick);
      agent.mode='offline';agent.path=[];agent.cursor=0;
    }
  }
  snapshot(){
    return {active:this.active,nextAdmission:this.nextAdmission,signalUntil:this.signalUntil,deliveries:this.deliveries,
      agents:this.agents.map(({pose,mode,waypoint,deadline,path,cursor})=>({
        id:pose.id,position:pose.position.slice(),mode,waypoint,deadline,
        remainingPath:path.slice(cursor).map(p=>p.slice())
      }))};
  }
}
