// SPDX-License-Identifier: Apache-2.0
import {Renderer} from '../../vendor/vanillajs/modules/render-webgl/index.js';
import {perspective,viewMatrix} from '../../vendor/vanillajs/modules/math/index.js';
import {readSplat,SPLAT_LIMIT,SPLAT_BYTES} from '../../modules/radiance/splats.js';
import {GaussianPass} from '../../modules/radiance/pass.js';
import {OrbitCamera} from '../../modules/radiance/orbit.js';
import {chargeField} from '../../modules/radiance/sample.js';

const $=id=>document.getElementById(id),canvas=$('view'),orbit=new OrbitCamera();
let cloud=chargeField(),name='Charge rings',renderer,pass,request=0;
function frameCloud(){
  const rect=canvas.getBoundingClientRect();orbit.fit(cloud,rect.width/Math.max(1,rect.height));
}
frameCloud();
function draw(){
  if(!renderer||!pass)return;
  const {position,orientation}=orbit.pose();
  renderer.begin(position,orientation,{fov:.95});
  const {width,height}=canvas;
  pass.draw(viewMatrix(position,orientation),perspective(.95,width/height,.05,4096),width,height);
  $('stats').textContent=pass.count+' visible / '+cloud.length+' splats';
}
function dispose(){pass?.dispose();renderer?.dispose();pass=null;renderer=null;}
function init(){
  try{renderer=new Renderer(canvas);pass=new GaussianPass(renderer);pass.setCloud(cloud);draw();$('status').textContent=name;}
  catch(e){dispose();$('status').textContent=e.message;}
}
function accept(next,label){
  pass?.setCloud(next);cloud=next;name=label;frameCloud();draw();$('status').textContent=label;
}
$('file').onchange=async e=>{
  const token=++request,file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>SPLAT_LIMIT*SPLAT_BYTES)throw RangeError('Cloud exceeds the 8192-splat budget');
    const buffer=await file.arrayBuffer();if(token===request)accept(readSplat(buffer),file.name);
  }catch(error){if(token===request)$('status').textContent=error.message;}
};
$('fit').onclick=()=>{frameCloud();draw();};
$('sample').onclick=()=>{request++;accept(chargeField(),'Charge rings');};
orbit.attach(canvas,draw);new ResizeObserver(draw).observe(canvas);
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();dispose();$('status').textContent='Graphics context lost.';});
canvas.addEventListener('webglcontextrestored',init);
window.addEventListener('pagehide',e=>{if(!e.persisted){request++;orbit.detach();dispose();}});
init();
