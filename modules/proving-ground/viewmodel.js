// SPDX-License-Identifier: Apache-2.0
import {box,shell} from './mesh.js';

const graphite=[.105,.16,.19], steel=[.38,.48,.49], ochre=[.87,.48,.16];
const enamel=[.76,.78,.65], lamp=[.25,1,.82], glove=[.21,.29,.29], seam=[.52,.62,.56];

export function buildViewmodels(atlas) {
  const part=build => atlas.part(build);
  const press=part(out => {
    shell(out,'z',0,0,0,[[-.48,.05,.044],[-.41,.066,.057],[-.16,.076,.068],[.075,.069,.063],[.14,.05,.049]],graphite);
    shell(out,'z',0,.016,0,[[-.39,.063,.039],[-.34,.073,.05],[-.16,.073,.05],[-.13,.061,.041]],ochre);
    for (let i=0; i<5; i++) box(out,0,.006,-.36+i*.034,.15,.031,.008,steel);
    box(out,0,.003,.141,.066,.042,.006,steel);
    box(out,0,.006,.146,.039,.009,.005,ochre);
    box(out,0,.071,-.37,.023,.018,.035,lamp);
    for (const side of [-1,1]) box(out,side*.039,.074,.065,.012,.024,.018,enamel);
    shell(out,'y',0,-.07,.055,[[-.12,.042,.047],[0,.045,.055],[.035,.04,.05]],graphite);
  });
  const fork=part(out => {
    shell(out,'z',0,-.004,0,[[-.28,.045,.042],[-.23,.089,.063],[.06,.087,.064],[.14,.052,.043]],steel);
    for (const side of [-1,1]) {
      shell(out,'z',side*.072,.019,0,[[-.55,.014,.017],[-.49,.026,.039],[-.22,.03,.047],[-.16,.029,.045]],enamel);
      box(out,side*.070,.059,-.33,.012,.012,.19,lamp);
      box(out,side*.078,.028,-.03,.026,.031,.155,ochre);
    }
    box(out,0,.004,.142,.074,.036,.007,graphite);
    box(out,0,.004,.147,.033,.009,.006,lamp);
    box(out,0,.062,.047,.03,.021,.053,lamp);
    shell(out,'y',0,-.07,.055,[[-.12,.042,.047],[0,.045,.055],[.035,.04,.05]],graphite);
  });
  const slide=part(out => {
    shell(out,'z',0,0,0,[[-.14,.036,.015],[-.12,.05,.027],[.055,.05,.027],[.087,.032,.016]],steel);
    box(out,0,.026,-.024,.019,.006,.088,lamp);
  });
  const cell=part(out => {
    shell(out,'y',0,0,0,[[-.065,.04,.053],[-.05,.05,.061],[.06,.05,.061]],ochre);
    for (const z of [-.036,0,.036]) box(out,0,-.018,z,.102,.023,.012,graphite);
  });
  const discharge=part(out => {
    shell(out,'z',0,0,0,[[-.14,.003,.003],[-.04,.048,.039],[0,.022,.022]],[1,.86,.48]);
  });
  const sleeve=part(out => {
    shell(out,'z',0,0,0,[[-.014,.045,.039],[.063,.061,.057],[.46,.080,.072]],glove);
    shell(out,'z',0,0,0,[[.008,.053,.047],[.035,.058,.051]],ochre);
  });
  const palm=part(out => {
    shell(out,'z',0,0,0,[[-.098,.033,.029],[-.074,.045,.04],[-.012,.048,.039],[.024,.038,.034]],glove);
    box(out,.036,.006,-.039,.019,.058,.073,seam);
    box(out,.044,.010,-.041,.012,.033,.047,ochre);
  });
  const knuckles=part(out => {
    for (let i=0; i<4; i++) {
      const y=.030-i*.022;
      box(out,0,y,0,.043,.018,.033,seam);
      box(out,-.032,y,.012,.035,.017,.022,glove);
      box(out,-.052,y,.005,.014,.016,.023,seam);
    }
  });
  const thumb=part(out => shell(out,'z',0,0,0,[[-.051,.012,.012],[-.032,.02,.019],[.012,.018,.017]],seam));
  return {press,fork,slide,cell,discharge,sleeve,palm,knuckles,thumb};
}

function hand(p, mesh, side, x, y, z, reach, curl) {
  // Mirrored glove geometry. The sleeve, wrist, fingers and thumb have
  // distinct pivots; the support wrist follows the removable power cell.
  p.push(x,y,z,0,0,0,side,1,1);
  p.push(0,0,0,.90-.19*reach,.56,-.18);
  p.draw(mesh.sleeve);
  p.pop();
  p.push(0,0,-.012,-.14-.34*reach,-.16,.13+.15*curl);
  p.draw(mesh.palm);
  p.push(-.026,-.005,.014,0,-.18-.42*curl,0);
  p.draw(mesh.knuckles);
  p.pop();
  p.push(-.033,.029,-.050,0,-.38,.30*curl);
  p.draw(mesh.thumb);
  p.pop();
  p.pop();
  p.pop();
}

export function drawViewmodel(p, mesh, world, model, aspect) {
  const {ads,recoil,flash}=world.view;
  const timer=world.state.weapons.find(row => row.actor==='player').timers[0];
  const duration=world.feel.profile().weapon.reload;
  const reach=timer.reloadRemaining>0 ? Math.sin(Math.PI*timer.reloadRemaining/duration) : 0;
  const speed=Math.min(1,Math.hypot(world.player.velocity[0],world.player.velocity[2])/5);
  const sway=(1-ads)*(.002+.008*speed);
  const x=.255*Math.min(1,aspect/1.55)*(1-ads)+sway*Math.sin(world.tick*.12);
  const y=-.143+.060*ads+sway*Math.sin(world.tick*.24)-.048*reach;
  p.push(x,y,-.67+recoil*.57,recoil*1.3-.23*reach,.14*(1-ads),-.035*(1-ads)+.49*reach);
  p.draw(model==='fork' ? mesh.fork : mesh.press);
  p.push(0,.05,.01+recoil*.62);
  p.draw(mesh.slide);
  p.pop();
  const cellY=-.10-.12*reach, cellZ=-.145+.09*reach;
  p.push(-.035*reach,cellY,cellZ,-.24*reach);
  p.draw(mesh.cell);
  p.pop();
  hand(p,mesh,1,.068,-.102,.134,0,Math.min(1,recoil*10));
  hand(p,mesh,-1,-.078-.035*reach,cellY-.022,cellZ+.049,reach,1-reach);
  if (flash>0) {
    p.push(0,0,model==='fork' ? -.55 : -.48,0,0,0,1,1,.45+flash*8);
    p.draw(mesh.discharge);
    p.pop();
  }
  p.pop();
}
