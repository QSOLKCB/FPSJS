// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {RangeSound} from '../modules/proving-ground/sound.js';

test('late audio permission cannot resurrect a paused or disposed room',async()=>{
  const states=[],sound=new RangeSound(s=>states.push(s));
  let finish,activations=0;
  sound.context={
    state:'suspended',resume:()=>new Promise(resolve=>{finish=resolve;}),
    suspend:async()=>{},close:async()=>{}
  };
  sound.mixer={activate:()=>activations++,silence:()=>{},dispose:()=>{}};
  const pending=sound.start();sound.pause();finish();await pending;
  assert.equal(activations,0);assert.equal(sound.active,false);
  const next=sound.start();finish();await next;assert.equal(activations,1);
  sound.pause();
  const last=sound.start();sound.dispose();finish();await last;
  assert.equal(activations,1);assert.equal(states.at(-1),'off');
});
