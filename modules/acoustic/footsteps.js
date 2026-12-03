// SPDX-License-Identifier: Apache-2.0
// Acoustic finishes on existing range geometry. The central steel walkway is
// flush with the stone floor and shares its collision surface.
export const WALKWAY=Object.freeze({left:-1.2,right:1.2,near:4,far:-20});

export function footMaterial([x,y,z],solids,radius=.35,walkway=WALKWAY){
  for(const {id,box} of solids){
    if(id==='floor'||Math.abs(y-box.max[1])>.025)continue;
    if(x+radius>box.min[0]&&x-radius<box.max[0]&&z+radius>box.min[2]&&z-radius<box.max[2]){
      if(id==='plateau'||id.startsWith('terrace-'))return 'stone';
      return id==='step'||id.startsWith('cover-')?'timber':'steel';
    }
  }
  return walkway&&x>=walkway.left&&x<=walkway.right&&z>=walkway.far&&z<=walkway.near?'steel':'stone';
}

export class Footsteps {
  reset(){this.grounded=false;this.distance=0;}
  constructor(){this.reset();}
  sample(player,solids,walkway=WALKWAY){
    const [x,,z]=player.position;
    const travel=player.grounded&&this.grounded?Math.hypot(x-this.x,z-this.z):0;
    this.x=x;this.z=z;this.grounded=player.grounded;
    // Exclude flight and discontinuities such as a new spawn.
    if(!player.grounded||travel>.5){this.distance=0;return null;}
    this.distance+=travel;
    const stride=player.crouched?1.05:1.45;
    if(travel===0||this.distance<stride)return null;
    this.distance-=stride;
    return footMaterial(player.position,solids,player.halfExtents[0],walkway);
  }
}
