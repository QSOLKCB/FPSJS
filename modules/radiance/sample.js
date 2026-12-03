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
      const color=ring<3?[1,.29+.055*ring,.11]:[.10,.69+.035*ring,.92];
      cloud.push(gaussian(center,[.039,.052,.108],q,[...color,.84]));
      if(i%4===0)cloud.push(gaussian(center,[.12,.13,.18],q,[...color,.19]));
    }
  }
  return Object.freeze(cloud);
}
