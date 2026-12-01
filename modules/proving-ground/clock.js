// SPDX-License-Identifier: Apache-2.0
import {FixedClock} from '../../vendor/vanillajs/modules/time/index.js';

// FPSJS-owned adapter: the pinned clock's update loop admits a whole tick
// within 1e-12 seconds, but its debt drop uses a strict >= comparison.
// Use the same tolerance only after exhausting the catch-up budget.
export class GroundClock extends FixedClock {
  constructor(){super({step:1/60,maxFrame:.1,maxSteps:5});}
  advance(seconds,update){
    const result=super.advance(seconds,update);
    if(!this.paused&&result.steps===this.maxSteps&&this.accumulator+1e-12>=this.step){
      const debt=Math.floor((this.accumulator+1e-12)/this.step)*this.step;
      this.accumulator=Math.max(0,this.accumulator-debt);
      result.dropped+=debt;
      result.alpha=this.accumulator/this.step;
    }
    return result;
  }
}
