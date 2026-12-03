// SPDX-License-Identifier: Apache-2.0
import {gaussian} from './splats.js';

// Original procedural field. Tangential anisotropy gives the charge rings
// a continuous profile while the larger, low-opacity kernels carry the glow.
export function chargeField(){
  const cloud=[];
  for(let ring=0;ring<7;ring++){
    const radius=.55+.32*Math.sin(ring*.53),h=(ring-3)*.24;
    for(let i=0;i<48;i++){
      const t=2*Math.PI*i/48+ring*.16;
      const center=[radius*Math.cos(t),h+.14*Math.sin(3*t+ring*.3),radius*Math.sin(t)];
      const q=[0,Math.sin(-t/2),0,Math.cos(-t/2)];
      const finish=ring<3?[1,.29+.055*ring,.11]:[.10,.69+.035*ring,.92];
      const light=.46+.50*(.5+.5*Math.cos(t-.9))+.04*Math.cos(5*t+ring);
      const color=finish.map(v=>v*light);
      cloud.push(gaussian(center,[.034,.039,.094],q,[...color,.84]));
      if(i%4===0)cloud.push(gaussian(center,[.11,.10,.16],q,[...color,.13]));
    }
  }
  return Object.freeze(cloud);
}
