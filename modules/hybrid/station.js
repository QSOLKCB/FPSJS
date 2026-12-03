// SPDX-License-Identifier: Apache-2.0
import {admitScene,SCENE_FORMAT} from './scene.js';
import {chargeField} from '../radiance/sample.js';

const box=(center,size,material)=>({center,size,material});
const instance=(id,asset,at,turn=0,scale=1)=>({id,asset,at,turn,scale});
export function signalStation(){
  const shell=[
    box([-9.75,1.9,-1],[.5,3.8,28],'slate'),box([9.75,1.9,-1],[.5,3.8,28],'slate'),
    box([0,1.9,-14.75],[19.5,3.8,.5],'slate'),box([0,1.9,12.75],[19.5,3.8,.5],'slate'),
    box([-2,1.05,-2],[5.6,2.1,.7],'slate'),box([-2,2.13,-2],[5.6,.07,.72],'copper'),
    box([3.5,.65,4.7],[2.3,1.3,2.2],'slate'),box([3.5,1.32,4.7],[2.3,.04,2.2],'aqua')
  ];
  for(const x of [-8,-1,1,8])shell.push(box([x,-.01,-1],[.075,.018,26],'line'));
  for(const z of [-11,-7,-3,1,5,9])shell.push(box([0,-.01,z],[18,.018,.035],'line'));
  for(const x of [-9.46,9.46])shell.push(box([x,2.5,-1],[.10,.105,27],'aqua'));
  const gantry=[];
  for(const x of [-8.7,8.7]){
    gantry.push(box([x,2.25,0],[.65,4.5,.7],'steel'),box([x,.4,0],[1.15,.8,1.15],'slate'),
      box([x,3.1,0],[.7,.26,.74],'copper'),box([x,4,.02],[1.5,.55,.78],'steel'));
  }
  gantry.push(box([0,4.5,0],[18,.42,.68],'steel'),box([0,4.25,0],[12,.08,.14],'aqua'));
  const relays=[[-4,3],[5,-2],[-3,-9]];
  return admitScene({format:SCENE_FORMAT,name:'Signal Station',grid:{origin:[-10,-15],size:[20,28],cell:1},spawn:[0,10],yaw:0,relays,exit:[0,-12.5],
    materials:[{id:'slate',rgb:[.22,.32,.36]},{id:'steel',rgb:[.38,.49,.5]},{id:'copper',rgb:[.99,.38,.13]},
      {id:'aqua',rgb:[.16,.86,.82]},{id:'line',rgb:[.29,.42,.43]}],
    assets:[{id:'housing',boxes:shell,splats:[]},{id:'gantry',boxes:gantry,splats:[]},{id:'coil',boxes:[],splats:chargeField()}],
    instances:[instance('station','housing',[0,0,0]),...[-11,-4,3,10].map((z,i)=>instance('arch-'+i,'gantry',[0,0,z])),
      ...relays.map(([x,z],i)=>instance('charge-'+i,'coil',[x,1.65,z],i,.88))]});
}
