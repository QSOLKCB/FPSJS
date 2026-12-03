// SPDX-License-Identifier: Apache-2.0
import {ProvingGround,NEUTRAL,verifyReplay,MAX_REPLAY_BYTES} from '../../modules/proving-ground/index.js';
import {GroundView,RENDER_PROFILES,FrameSamples,frameDisplayKey} from '../../modules/proving-ground/render.js';
import {ImpactEffects} from '../../modules/fx/impacts.js';
import {RangeSound} from '../../modules/proving-ground/sound.js';
import {GroundClock} from '../../modules/proving-ground/clock.js';
import {ReplayLog} from '../../modules/proving-ground/replay-log.js';
const $=id=>document.getElementById(id),canvas=$('view'),overlay=$('overlay'),status=$('status');
const courseId=new URLSearchParams(location.search).get('course')==='relay-basin'?'relay-basin':'range';
const clock=new GroundClock(),samples=new FrameSamples();
const effects=new ImpactEffects(),fxSwitch=$('fx');
const sound=new RangeSound(state=>{
  canvas.dataset.audio=state;
  if(state==='unavailable')$('sound-status').textContent='Audio unavailable. The range is silent.';
  else if(state==='on'||!$('sound').checked)$('sound-status').textContent='';
});
const soundSwitch=$('sound');
soundSwitch.onchange=()=>{if(!soundSwitch.checked)sound.pause();};
const relay=courseId==='range'&&new URLSearchParams(location.search).get('drill')==='relay';
let world=new ProvingGround(relay?'relay':courseId),tape=new ReplayLog(world),view,running=false,pending=false,mode='',raf=0,last=null,disposed=false,contextLost=false,generation=0,replayGeneration=0;
const keys=new Set(),edges=new Set(),cmd=[...NEUTRAL];let yaw=0,pitch=0,mouseFire=false,mouseADS=false,drag=false,fireEdge=false,perfAt=0;
const tracked=new Set(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','Space','KeyC','KeyR','KeyF','KeyQ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
const hudNodes={ammo:$('ammo'),targets:$('targets'),score:$('score'),clock:$('clock'),perf:$('perf')};
const cross=$('cross'), visual={model:'press',regions:false,detail:'auto'};
const courseName=relay?'Relay Drill':world.course.label;
if(relay){
  $('objective').textContent='Clear the moving automatons. Approach one or fire to send a responder to the gold relay pad.';
  $('relay-status').hidden=false;
  $('drill-link').href='./';$('drill-link').textContent='Open stationary range';
}
function draw(){
  if(!view)return;
  view.draw(world,visual,fxSwitch.checked?effects:null);
  if(canvas.dataset.fx===view.fxProfile)return;
  canvas.dataset.fx=view.fxProfile;
  $('fx-status').textContent=view.fxProfile==='direct'?'Bloom unavailable on this renderer.':'';
}
fxSwitch.onchange=()=>{effects.reset();draw();};
$('course-name').textContent=courseName.toUpperCase();
$('heading').textContent=courseName.toUpperCase();
const alternate=$('alternate');
alternate.href=courseId==='range'?'?course=relay-basin':'?course=range';
alternate.textContent=courseId==='range'?'Enter Relay Basin':'Enter Proving Ground';
const hud={ammo:-1,reserve:-1,reloading:null,targets:-1,shots:-1,hits:-1,sec:-1,hit:null,perf:null,perfKey:NaN};
function invalidateHUD(){hud.ammo=hud.reserve=hud.targets=hud.shots=hud.hits=hud.sec=-1;
  hud.reloading=hud.hit=hud.perf=null;hud.perfKey=NaN;}
function writePerf(value){if(hud.perf!==value){hud.perf=value;hudNodes.perf.textContent=value;}}
function updateHUD(){
  if(world.encounter&&(hud.active!==world.encounter.active||hud.deliveries!==world.encounter.deliveries)){
    hud.active=world.encounter.active;hud.deliveries=world.encounter.deliveries;
    $('relay-status').textContent='Relays: '+hud.deliveries+(hud.active?' · signal in transit':' · patrolling');
  }

  const timer=world.state.weapons.find(w=>w.actor==='player').timers[0],reloading=timer.reloadRemaining>0;
  if(hud.ammo!==timer.ammo||hud.reserve!==timer.reserve||hud.reloading!==reloading){
    hud.ammo=timer.ammo;hud.reserve=timer.reserve;hud.reloading=reloading;
    hudNodes.ammo.textContent=reloading?'RELOADING':timer.ammo+' / '+timer.reserve;
  }
  if(hud.targets!==world.remaining){hud.targets=world.remaining;hudNodes.targets.textContent='Targets: '+world.remaining;}
  if(hud.hits!==world.hits||hud.shots!==world.shots){hud.hits=world.hits;hud.shots=world.shots;hudNodes.score.textContent='Hits: '+world.hits+' / Shots: '+world.shots;}
  const sec=Math.floor(world.tick/60);
  if(hud.sec!==sec){hud.sec=sec;hudNodes.clock.textContent=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');}
  const hit=world.view.hit>0;
  if(hud.hit!==hit){hud.hit=hit;cross.classList.toggle('hit',hit);}

}
function clearInput(){keys.clear();edges.clear();yaw=0;pitch=0;mouseFire=false;mouseADS=false;drag=false;fireEdge=false;}
function pause(message='Paused. Choose a mode to resume.',release=true){
  sound.pause();
  generation++;const was=running||pending;running=false;pending=false;cancelAnimationFrame(raf);last=null;clock.setPaused(true);clearInput();
  if(was&&!tape.faulted){try{tape.cancel();}catch(e){message='Runtime error: '+e.message;}}
  if(release&&document.pointerLockElement===canvas)document.exitPointerLock();
  overlay.hidden=false;syncReady();
  status.textContent=tape.faulted?message+' Recording faulted; restart required.':message;
  $('heading').textContent=tape.faulted?'RECORDING FAULT':world.remaining===0?'RANGE CLEARED':world.complete?'TIME LIMIT':courseName.toUpperCase();
  if(!tape.faulted)updateHUD();
}
function ready(){return !disposed&&!contextLost&&!!view&&!world.complete&&!tape.faulted;}
function syncReady(){profileSelect.disabled=disposed||contextLost||!view;const available=ready();$('start').disabled=!available;$('fallback').disabled=!available;$('save').disabled=tape.faulted;canvas.dataset.renderer=available?'ready':disposed?'disposed':contextLost?'lost':tape.faulted?'faulted':view?'complete':'unavailable';}
function begin(kind){
  if(!ready())return false;
  generation++;clearInput();running=true;pending=false;mode=kind;overlay.hidden=true;clock.reset();clock.setPaused(false);samples.clear();last=null;perfAt=0;canvas.focus();raf=requestAnimationFrame(frame);return true;
}
$('start').onclick=()=>{
  if(pending||running||!ready())return;
  if(!canvas.requestPointerLock){status.textContent='Pointer Lock unavailable; choose play without capture.';return;}
  pending=true;status.textContent='Requesting capture…';const token=++generation;
  if(soundSwitch.checked)sound.start();
  setTimeout(()=>{if(token===generation&&pending)pause('Capture unavailable; request timed out. Choose play without capture.');},3000);
  try{const result=canvas.requestPointerLock();if(result?.catch)result.catch(()=>{if(token===generation&&pending)pause('Capture denied. Choose play without capture.');});}catch{pause('Capture unavailable. Choose play without capture.');}
};
$('fallback').onclick=()=>{if(pending||running||world.complete)return;if(begin('fallback')&&soundSwitch.checked)sound.start();};
document.addEventListener('pointerlockchange',()=>{
  if(document.pointerLockElement===canvas){
    if(pending){if(!begin('locked')){pause('Renderer unavailable. Cannot start.');}}
    else if(!running||mode!=='locked')document.exitPointerLock();
  }
  else if(running&&mode==='locked'||pending)pause('Mouse released. Resume deliberately.',false);
});
document.addEventListener('pointerlockerror',()=>{if(pending)pause('Capture denied. Choose play without capture.');});
const profileSelect = $('profile');
function changeProfile(profile) {
  if (!view || contextLost || disposed) return;
  try {
    view.setProfile(profile);
    draw();
    profileSelect.value = profile;
    $('profile-name').textContent = profileSelect.selectedOptions[0].textContent;
  } catch (e) {
    profileSelect.value = view.profile;
    status.textContent = 'Visual profile unavailable: ' + e.message;
    if (running) $('profile-name').textContent = profileSelect.selectedOptions[0].textContent + ' · switch unavailable';
  }
}
profileSelect.onchange = () => changeProfile(profileSelect.value);
window.addEventListener('keydown',e=>{
  if (running && e.code === 'KeyV' && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    if (!e.repeat) changeProfile(RENDER_PROFILES[(RENDER_PROFILES.indexOf(view.profile) + 1) % RENDER_PROFILES.length]);
    return;
  }
  if(e.code==='Escape'&&(running||pending)){pause();return;}
  if(!running||!tracked.has(e.code)||e.ctrlKey||e.altKey||e.metaKey)return;e.preventDefault();
  if(!e.repeat&&!keys.has(e.code)){keys.add(e.code);edges.add(e.code);}
});
window.addEventListener('keyup',e=>{keys.delete(e.code);});
window.addEventListener('blur',()=>{if(running||pending)pause('Focus lost. Resume deliberately.');});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(running||pending))pause('Tab hidden. Resume deliberately.');});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('mousedown',e=>{if(!running)return;if(e.button===0){if(!mouseFire)fireEdge=true;mouseFire=true;}if(e.button===2){mouseADS=true;drag=true;}});
window.addEventListener('mouseup',e=>{if(e.button===0)mouseFire=false;if(e.button===2){mouseADS=false;drag=false;}});
window.addEventListener('mousemove',e=>{if(!running||!(mode==='locked'||drag))return;if(Number.isFinite(e.movementX)&&Number.isFinite(e.movementY)){yaw=Math.max(-1024,Math.min(1024,yaw-e.movementX*.002));pitch=Math.max(-1024,Math.min(1024,pitch-e.movementY*.002));}});
const down=k=>keys.has(k)?1:0, take=k=>edges.has(k)?1:0;
const limit=x=>Math.max(-Math.PI,Math.min(Math.PI,x));
function tick(){
  cmd[0]=down('KeyD')-down('KeyA');cmd[1]=down('KeyS')-down('KeyW');
  yaw+=(down('ArrowLeft')-down('ArrowRight'))*.025;pitch+=(down('ArrowUp')-down('ArrowDown'))*.025;
  cmd[2]=limit(yaw);cmd[3]=limit(pitch);yaw-=cmd[2];pitch-=cmd[3];
  cmd[4]=take('Space');cmd[5]=down('KeyC');cmd[6]=down('ShiftLeft')||down('ShiftRight');cmd[7]=take('KeyF')||Number(fireEdge);cmd[8]=take('KeyR');cmd[9]=down('KeyQ')||Number(mouseADS);
  edges.clear();fireEdge=false;
  if(tape.step(cmd)){
    if(fxSwitch.checked)effects.step(world.events,world.course.solids);
    sound.tick(world);
  }
  if(world.complete)pause(world.remaining===0?'All training targets cleared. Save your replay or restart.':'Session tick limit reached.');
}
function frame(now){
  if(!running)return;
  try{
    const previousTick=world.tick;
    if(last!==null){const dt=now-last;samples.add(dt);clock.advance(dt/1000,tick);}last=running?now:null;
    draw();if(previousTick!==world.tick)updateHUD();
    if(now-perfAt>=1000){
      perfAt=now;const ms=samples.p95(),key=frameDisplayKey(ms);
      if(hud.perfKey!==key){hud.perfKey=key;writePerf('RAF p95: '+ms.toFixed(1)+' ms');}
    }
    if(running)raf=requestAnimationFrame(frame);
  }catch(e){pause('Runtime error: '+e.message);}
}
$('detail').onchange=e=>{visual.detail=e.target.value;draw();};
$('regions').onchange=e=>{visual.regions=e.target.checked;draw();};
$('model').onchange=e=>{visual.model=e.target.value;draw();};
$('restart').onclick=()=>{if(disposed||contextLost)return;pause('Fresh range. Choose a mode.');effects.reset();world=new ProvingGround(relay?'relay':courseId);tape=new ReplayLog(world);samples.clear();invalidateHUD();writePerf('Frame samples: 0');$('heading').textContent=courseName.toUpperCase();draw();updateHUD();syncReady();status.textContent='Fresh range. Choose a mode.';};
$('save').onclick=()=>{let source;try{source=tape.serialize();}catch(e){status.textContent='Replay unavailable: '+e.message;syncReady();return;}const blob=new Blob([source],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=relay?'fpsjs-relay-drill.json':courseId==='range'?'fpsjs-proving-ground.json':'fpsjs-relay-basin.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('load').onchange=async e=>{const request=++replayGeneration,token=generation,file=e.target.files[0];e.target.value='';if(!file)return;const current=()=>request===replayGeneration&&token===generation;try{if(file.size>MAX_REPLAY_BYTES)throw Error('replay too large');const source=await file.text();if(!current())return;const result=verifyReplay(source);if(current())status.textContent='Verified: '+result.tick+' ticks, '+result.hits+' hits.';}catch(err){if(current())status.textContent='Rejected: '+err.message;}};
function initializeView() {
  view = new GroundView(canvas,'flat',courseId);
  try {
    view.setProfile(profileSelect.value);
  } catch (e) {
    profileSelect.value = 'flat';
    status.textContent = 'Using flat colour. ' + e.message;
  }
  $('profile-name').textContent = profileSelect.selectedOptions[0].textContent;
  draw();
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;pause('WebGL context lost. Waiting for restoration.');view?.dispose();view=null;syncReady();});
canvas.addEventListener('webglcontextrestored',()=>{if(disposed)return;try{initializeView();contextLost=false;status.textContent=tape.faulted?'Recording faulted; restart required.':'WebGL restored. Resume deliberately.';}catch(e){view?.dispose();view=null;contextLost=true;status.textContent=e.message;}finally{syncReady();}});
window.addEventListener('pagehide',e=>{pause('Page hidden.');if(!e.persisted){disposed=true;sound.dispose();view?.dispose();syncReady();}});
try{initializeView();updateHUD();}catch(e){view?.dispose();view=null;status.textContent='Renderer initialization failed: '+e.message;console.error(e);}finally{syncReady();}
