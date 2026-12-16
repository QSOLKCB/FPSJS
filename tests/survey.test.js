// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyScene,SignalMission} from '../modules/sdk/index.js';
const scene=(height,width)=>({
  format:'fpsjs.scene.v1',name:'Survey',grid:{origin:[-5,-5],size:[10,10],cell:1},
  spawn:[0,4],relays:[[0,-2]],exit:[0,-4],yaw:0,
  materials:[{id:'brick',rgb:[1,0,0]}],
  assets:[{id:'wall',splats:[],boxes:[{center:[0,height/2,0],size:[width,height,1],material:'brick'}]}],
  instances:[-1,1].map((z,i)=>({id:i?'near':'far',at:[0,0,z],turn:0,scale:1,asset:'wall'}))
});
test('detour, nearest eye blocker and detached paths',()=>{
  const s=scene(2,2),r=surveyScene(s);
  assert.ok(r.connected&&r.distance>8);
  assert.equal(r.legs[0].blocker,'near');
  assert.equal(r.legs[1].distance,2);
  r.legs[0].path[0][0]=99;
  assert.deepEqual(s.spawn,[0,4]);
  new SignalMission(s);
});
test('a low barrier can interrupt the walk while leaving the view clear',()=>{
  const s=scene(1,10),r=surveyScene(s);
  assert.equal(r.legs[0].blocker,null);
  assert.equal(r.distance,null);
  assert.equal(r.connected,false);
  assert.throws(()=>new SignalMission(s),/Unreachable/);
  s.instances=[];assert.equal(surveyScene(s).distance,8);
});
