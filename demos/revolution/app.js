// SPDX-License-Identifier: Apache-2.0
import {signalStation,readScene,SignalMission,HybridView,GroundClock,orientation,verifyRun,RUN_BYTES} from '../../modules/sdk/index.js';
import {PREVIEW_KEY,saveFile} from '../../modules/hybrid/local-files.js';

const $=id=>document.getElementById(id),canvas=$('view'),clock=new GroundClock(),held=new Set();
let source,mission,view,active=false,previous=0,frame=0,lookX=0,lookY=0,use=0,request=0,captureRequest=0;
const report=s=>{$('status').textContent=s;};
function hud(){
  if(!mission)return;
  const s=mission.state,{relays,exit}=mission.world.scene;
  const remaining=relays.filter((_,i)=>!(s.mask&(1<<i)));
  const near=p=>Math.hypot(s.position[0]-p[0],s.position[1]-p[1]);
  const target=remaining.reduce((a,b)=>!a||near(b)<near(a)?b:a,null)??exit;
  const heading=Math.atan2(s.position[0]-target[0],s.position[1]-target[1])-s.yaw;
  const degrees=Math.atan2(Math.sin(heading),Math.cos(heading))*180/Math.PI;
  const direction=Math.abs(degrees)<18?'ahead':Math.abs(degrees)>148?'behind':degrees>0?'left':'right';
  const operable=near(target)<=1.55&&mission.world.floor.clear(s.position,target);
  $('objective').textContent=s.phase==='extracted'?'Signal restored · extracted':s.phase==='timeout'?'Signal window closed':
    (relays.length-remaining.length)+'/'+relays.length+' relays · '+(remaining.length?'Relay':'Exit')+
    ' '+near(target).toFixed(1)+' m '+direction+(operable?' · E to operate':'');
  $('phase').textContent=(s.phase==='running'?(active?'Live':'Paused'):s.phase)+' · tick '+s.ticks;
  $('play').textContent=active?'Pause':s.ticks?'Resume':'Start mission';
  $('play').disabled=!view||s.phase!=='running';$('capture').disabled=$('play').disabled;
}
function draw(){
  if(!view||!mission)return;
  const s=mission.state;
  view.setRelays(s.mask);view.draw([s.position[0],1.59,s.position[1]],orientation(s.yaw,s.pitch),$('mode').value);
}
function pause(){
  captureRequest++;active=false;clock.setPaused(true);held.clear();lookX=lookY=use=0;
  cancelAnimationFrame(frame);if(document.pointerLockElement===canvas)document.exitPointerLock();hud();
}
function tick(){
  if(mission.phase!=='running')return;
  const axis=(a,b)=>Number(held.has(a))-Number(held.has(b));
  const bound=v=>Math.max(-127,Math.min(127,Math.round(v)));
  const turn=bound(8*axis('ArrowLeft','ArrowRight')+lookX),pitch=bound(6*axis('KeyI','KeyK')+lookY);
  const forward=Number(held.has('KeyW')||held.has('ArrowUp'))-Number(held.has('KeyS')||held.has('ArrowDown'));
  mission.step([axis('KeyD','KeyA'),forward,turn,pitch,use]);lookX=lookY=use=0;
}
function loop(now){
  if(!active)return;clock.advance(Math.max(0,(now-previous)/1000),tick);previous=now;draw();hud();
  if(mission.phase!=='running'){pause();report(mission.phase==='extracted'?'Mission complete. Your run is ready to save.':'Time expired. Restart to try again.');}
  else frame=requestAnimationFrame(loop);
}
function start(){
  if(!view||!mission||mission.phase!=='running'||active)return;
  active=true;clock.setPaused(false);previous=performance.now();canvas.focus();hud();frame=requestAnimationFrame(loop);
}
function reset(){
  pause();mission=new SignalMission(source);clock.reset();$('name').textContent=source.name;
  report('');draw();hud();
}
function graphics(){
  try{view=new HybridView(canvas,source);draw();hud();}
  catch(e){report(e.message);hud();}
}
$('play').onclick=()=>active?pause():start();
$('restart').onclick=()=>{if(source)reset();};
$('capture').onclick=async()=>{
  start();if(!active||document.pointerLockElement===canvas)return;
  const token=++captureRequest;
  try{
    await canvas.requestPointerLock();
    if(!active&&document.pointerLockElement===canvas)document.exitPointerLock();
  }catch{
    if(token===captureRequest&&active&&document.pointerLockElement!==canvas)report('Mouse capture unavailable. Arrow keys turn the view.');
  }
};
$('save').onclick=()=>{if(mission)saveFile('signal-station-run.json',mission.save());};
$('replay').onchange=async e=>{
  const token=++request,file=e.target.files[0];e.target.value='';if(!file)return;
  try{if(file.size>RUN_BYTES)throw RangeError('Run exceeds the byte budget');const text=await file.text();
    if(token!==request)return;const s=verifyRun(text);report('Verified '+s.ticks+' ticks · '+s.phase);}
  catch(error){if(token===request)report(error.message);}
};
$('mode').onchange=()=>{draw();if(active)canvas.focus();};
const codes=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyI','KeyK','KeyE'];
window.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&active){pause();return;}
  if(!active||!codes.includes(e.code)||document.activeElement!==canvas)return;
  e.preventDefault();held.add(e.code);if(e.code==='KeyE'&&!e.repeat)use=1;
});
window.addEventListener('keyup',e=>held.delete(e.code));
document.addEventListener('mousemove',e=>{if(active&&document.pointerLockElement===canvas){lookX-=e.movementX*.5;lookY-=e.movementY*.5;}});
document.addEventListener('pointerlockchange',()=>{
  if(document.pointerLockElement===canvas){if(!active)document.exitPointerLock();}
  else if(active)pause();
});
window.addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
canvas.addEventListener('blur',()=>{held.clear();lookX=lookY=use=0;});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();pause();view?.dispose();view=null;hud();report('Graphics context lost. Mission paused.');});
canvas.addEventListener('webglcontextrestored',()=>{graphics();if(view)report('Graphics restored. Resume when ready.');});
new ResizeObserver(draw).observe(canvas);
window.addEventListener('pagehide',e=>{pause();if(!e.persisted){request++;view?.dispose();view=null;}});
try{
  if(new URLSearchParams(location.search).get('source')==='foundry'){
    source=readScene(sessionStorage.getItem(PREVIEW_KEY));$('foundry').href='../../foundry/?resume=1';
  }else source=signalStation();
  reset();graphics();
}catch(e){report(e.message);$('play').disabled=$('capture').disabled=$('restart').disabled=$('save').disabled=true;}
