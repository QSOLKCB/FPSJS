// SPDX-License-Identifier: Apache-2.0
import {box,shell,triangle} from './mesh.js';
import {RANGE} from './courses.js';

const stone=[.35,.40,.40];
const basalt=[.30,.32,.32], gold=[.91,.62,.27], metal=[.24,.38,.40], mint=[.26,.88,.78];
// A continuous ring around the collision perimeter. Adjacent patches sample
// the same integer boundary parameters, even when they select different LOD.
const SUBDIVISIONS=8, SECTORS=3;
function ridgeVertex(bounds,side,t,v) {
  const apron=1+v*22;
  const left=bounds.min[0]-apron, right=bounds.max[0]+apron;
  const north=bounds.min[2]-apron, south=bounds.max[2]+apron;
  let x,z;
  switch (side) {
    case 0: x=left+(right-left)*t; z=north; break;
    case 1: x=right; z=north+(south-north)*t; break;
    case 2: x=right-(right-left)*t; z=south; break;
    default: x=left; z=south-(south-north)*t; break;
  }
  const crest=6.6+2.7*Math.sin(x*.24+z*.17)+1.8*Math.cos(z*.38-x*.12);
  const y=-1.4+v*4+Math.sin(v*Math.PI*.93)*crest+v*1.6*Math.sin(x*.73+z*.43);
  return [x,y,z];
}

function rockFace(out,a,b,c) {
  const slope=(a[1]+b[1]+c[1])/3;
  const abx=b[0]-a[0], aby=b[1]-a[1], abz=b[2]-a[2];
  const acx=c[0]-a[0], acy=c[1]-a[1], acz=c[2]-a[2];
  const nx=aby*acz-abz*acy, ny=abz*acx-abx*acz, nz=abx*acy-aby*acx;
  const light=.72+.27*(Math.sign(ny)*(ny-nx*.45+nz*.22)/Math.hypot(nx,ny,nz));
  const tint=slope>6 ? [.57,.43,.36] : slope>2 ? [.43,.38,.38] : [.33,.34,.36];
  triangle(out,a,b,c,tint.map(v=>v*light));
}

function ridgePatch(atlas,bounds,side,sector) {
  const n=SUBDIVISIONS;
  const grid=Array.from({length:n+1},(_,j)=>Array.from({length:n+1},(_,i)=>
    ridgeVertex(bounds,side,(sector+i/n)/SECTORS,j/n)));
  const fine=atlas.part(out=>{
    for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
      const a=grid[j][i], b=grid[j][i+1], c=grid[j+1][i+1], d=grid[j+1][i];
      rockFace(out,a,b,c);
      rockFace(out,a,c,d);
    }
  });
  const coarse=atlas.part(out=>{
    const center=grid[n/2][n/2];
    for (let i=0; i<n; i++) {
      rockFace(out,center,grid[0][i],grid[0][i+1]);
      rockFace(out,center,grid[i][n],grid[i+1][n]);
      rockFace(out,center,grid[n][i+1],grid[n][i]);
      rockFace(out,center,grid[i+1][0],grid[i][0]);
    }
  });
  const [x,,z]=grid[0][n/2];
  return {x,z,fine,coarse,detailed:false};
}

function skyline(out,bounds) {
  const cx=(bounds.min[0]+bounds.max[0])/2, cz=(bounds.min[2]+bounds.max[2])/2;
  const horizon=[.60,.49,.37], zenith=[.095,.22,.28];
  for (let i=0; i<32; i++) {
    const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
    const ax=cx+92*Math.cos(a),az=cz+92*Math.sin(a),bx=cx+92*Math.cos(b),bz=cz+92*Math.sin(b);
    out.push(ax,-8,az,...horizon,bx,-8,bz,...horizon,bx,72,bz,...zenith,
      ax,-8,az,...horizon,bx,72,bz,...zenith,ax,72,az,...zenith);
    triangle(out,[ax,72,az],[bx,72,bz],[cx,94,cz],zenith);
  }
  // Original relay masts outside the perimeter. Their outriggers clear the
  // playable floor and the gate openings on the inside of the walls.
  for (const [dx,dz,height] of [[-.68,-6,11],[.64,-9,14],[.9,-3,8]]) {
    const x=cx+dx*(bounds.max[0]-cx), z=bounds.min[2]+dz;
    shell(out,'y',x,0,z,[[0,1.6,1.3],[3,1.3,1.0],[height-2,.65,.65],[height,.50,.50]],basalt);
    for (let y=4; y<height; y+=2) box(out,x,y,z,2,.16,1.65,metal);
    box(out,x,height,z,3,.28,1.35,gold);
    box(out,x,height+1.4,z,.16,2.8,.16,metal);
    box(out,x,height+2.78,z,.25,.14,.25,mint);
  }
}

function fixtures(out,course) {
  const {min,max}=course.solids[0].box;
  // Paired conduits and service panels mounted on the inside wall faces.
  for (const side of [-1,1]) {
    const x=side*(max[0]-.49);
    for (let z=min[2]+3; z<max[2]-1; z+=4.5) {
      box(out,x,3.3,z,.055,.86,1.9,basalt);
      box(out,x-side*.032,3.32,z,.028,.46,1.57,metal);
      box(out,x-side*.057,3.42,z,.026,.055,1.09,mint);
    }
  }
  const north=min[2]+.5;
  for (let x=min[0]+1.5; x<max[0]-1; x+=2.3) {
    box(out,x,2.74,north+.012,1.92,1.9,.034,basalt);
    box(out,x,3.36,north+.037,1.44,.13,.034,metal);
    box(out,x,2.07,north+.037,.88,.07,.034,gold);
  }
  for (const s of course.solids) {
    if (!s.id.startsWith('cover-') && !s.id.startsWith('pump-')) continue;
    const {min:lo,max:hi}=s.box;
    const cx=(lo[0]+hi[0])/2, width=hi[0]-lo[0];
    box(out,cx,hi[1]*.52,hi[2]+.008,width*.79,hi[1]*.57,.022,basalt);
    for (let i=-2; i<=2; i++) {
      box(out,cx+i*width*.12,hi[1]*.53,hi[2]+.022,.067,hi[1]*.36,.02,metal);
    }
    box(out,cx,hi[1]*.94,hi[2]+.011,width*.9,.056,.026,gold);
  }
  if (course===RANGE) {
    for (const x of [-1.52,1.52]) for (let z=-22; z<=5; z+=2.4) {
      box(out,x,.012,z,.042,.012,1.47,stone);
    }
  } else {
    for (let x=-8; x<11; x+=1.8) {
      box(out,x,3.96,-14.987,.09,.08,.036,mint);
    }
    for (const x of [-1.8,1.8]) for (let z=0; z<=7; z+=1.5) {
      box(out,x,.011,z,.12,.014,.7,gold);
    }
  }
}

export class RangeEnvironment {
  constructor(atlas,course) {
    const bounds=course.solids[0].box;
    this.backdrop=atlas.part(out=>{skyline(out,bounds);fixtures(out,course);});
    this.patches=[];
    for (let side=0; side<4; side++) for (let sector=0; sector<SECTORS; sector++) {
      this.patches.push(ridgePatch(atlas,bounds,side,sector));
    }
    this.stats={fine:0,coarse:0,triangles:0};
  }

  draw(p,eye,detail='auto') {
    p.draw(this.backdrop);
    const stats=this.stats;
    stats.fine=0; stats.coarse=0; stats.triangles=0;
    for (const patch of this.patches) {
      const dx=eye[0]-patch.x, dz=eye[2]-patch.z;
      // Enter at 14 m, leave at 18 m. Forced comparisons do not change
      // hysteresis history for the automatic setting.
      const limit=patch.detailed ? 18 : 14;
      patch.detailed=dx*dx+dz*dz<limit*limit;
      const fine=detail==='fine' || (detail!=='coarse' && patch.detailed);
      const part=fine ? patch.fine : patch.coarse;
      if (fine) stats.fine++; else stats.coarse++;
      stats.triangles+=part.count/3;
      p.draw(part);
    }
  }
}
