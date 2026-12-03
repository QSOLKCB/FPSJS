// SPDX-License-Identifier: Apache-2.0
import {actorRegions3D} from '../../vendor/vanillajs/modules/combat3d/index.js';
import {box,shell} from './mesh.js';

const iron=[.23,.31,.32], brass=[.94,.49,.15], ceramic=[.79,.76,.58];
const dark=[.095,.15,.17], cyan=[.22,.99,.86], hot=[1,.91,.50];

// Geometry is authored in head/body region coordinates, each spanning
// [-.5,.5]. Joints move inside that envelope, including on a damage pulse.
export function buildActorMeshes(atlas) {
  const torso=atlas.part(out => {
    for (const side of [-1,1]) {
      box(out,side*.25,-.455,0,.36,.09,.88,iron);
      shell(out,'y',side*.23,0,0,[[-.43,.13,.21],[-.25,.105,.16],[-.10,.14,.19]],ceramic);
      box(out,side*.25,-.29,.18,.15,.14,.12,brass);
    }
    shell(out,'y',0,0,0,[[-.15,.32,.23],[-.07,.36,.29],[.02,.27,.22]],iron);
    shell(out,'y',0,0,0,[[-.025,.26,.29],[.19,.40,.42],[.34,.39,.41],[.42,.21,.24]],brass);
    box(out,0,.20,.421,.43,.082,.027,dark);
    for (let i=-1; i<=1; i++) box(out,i*.11,.20,.439,.055,.042,.013,cyan);
    shell(out,'y',0,0,0,[[.40,.14,.17],[.5,.13,.16]],iron);
  },false,'target');
  const arm=atlas.part(out => {
    shell(out,'y',0,0,0,[[-.22,.055,.09],[-.13,.068,.14],[.04,.065,.14]],iron);
    box(out,0,.018,.07,.125,.09,.14,ceramic);
  },false,'bulkhead');
  const helmet=atlas.part(out => {
    shell(out,'y',0,0,0,[[-.5,.31,.32],[-.30,.48,.46],[.27,.48,.46],[.50,.31,.32]],ceramic);
    box(out,0,.045,.452,.74,.30,.055,dark);
    for (const side of [-1,1]) box(out,side*.33,-.27,.398,.12,.15,.078,brass);
  },false,'enamel');
  const optic=atlas.part(out => box(out,0,0,0,.22,.11,.026,cyan),false,'signal');
  const pulse=atlas.part(out => box(out,0,0,0,.58,.09,.022,hot),false,'signal');
  function wire(color) {
    return atlas.part(out => {
      for (let axis=0; axis<3; axis++) {
        for (const a of [-.5,.5]) for (const b of [-.5,.5]) {
          for (const end of [-.5,.5]) {
            const v=[a,b];
            v.splice(axis,0,end);
            out.push(...v,...color);
          }
        }
      }
    },true,'signal');
  }
  return {torso,arm,helmet,optic,pulse,headWire:wire(cyan),bodyWire:wire(brass)};
}

// Snapshots are copied upstream. Cache by canonical identity and scalar pose,
// never by snapshot object identity or sorted array index.
export class ActorDisplay {
  constructor(atlas) {
    this.mesh=buildActorMeshes(atlas);
    this.poses=new Map();
  }

  regions(actor) {
    const [x,y,z]=actor.position;
    let pose=this.poses.get(actor.id);
    if (!pose || pose.x!==x || pose.y!==y || pose.z!==z || pose.height!==actor.height) {
      pose={x,y,z,height:actor.height,regions:actorRegions3D(actor)};
      this.poses.set(actor.id,pose);
    }
    return pose.regions;
  }

  draw(p, world, showRegions, shadow=false) {
    const mesh=this.mesh;
    for (const actor of world.state.actors) {
      if (actor.id==='player' || actor.health<=0) continue;
      const cue=world.impacts.get(actor.id);
      const age=cue ? world.tick-cue.tick : Infinity;
      const phase=world.tick*.065+actor.position[0]*.43;
      for (const {part,box:{min,max}} of this.regions(actor)) {
        p.push((min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2,0,0,0,
          max[0]-min[0],max[1]-min[1],max[2]-min[2]);
        const hit=age>=0 && age<12 && cue.part===part;
        const impulse=hit ? 1-age/12 : 0;
        if (part==='head') {
          p.draw(mesh.helmet);
          p.push(.21*Math.sin(phase),.045-.07*impulse,.484);
          p.draw(mesh.optic);
          p.pop();
        } else {
          p.draw(mesh.torso);
          for (let side=-1; side<=1; side+=2) {
            p.push(side*.423,.19,0,side*.22*Math.sin(phase)+.22*impulse);
            p.draw(mesh.arm);
            p.pop();
          }
        }
        if(part==='body'&&world.encounter?.active===actor.id&&!shadow){
          p.push(0,.20,.46);p.draw(mesh.pulse);p.pop();
        }
        if (hit && !shadow) {
          p.push(0,part==='head' ? -.12 : .28,.487,0,0,0,.4+.6*impulse,1,1);
          p.draw(mesh.pulse);
          p.pop();
        }
        if (showRegions) p.draw(part==='head' ? mesh.headWire : mesh.bodyWire);
        p.pop();
      }
    }
  }
}
