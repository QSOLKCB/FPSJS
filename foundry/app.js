// SPDX-License-Identifier: Apache-2.0
import {readScene,boundedJSON,LIMITS} from '../modules/hybrid/scene.js';
import {HybridView} from '../modules/hybrid/view.js';
import {OrbitCamera} from '../modules/radiance/orbit.js';
import {readSplat,writeSplat,SPLAT_BYTES,SPLAT_LIMIT} from '../modules/radiance/splats.js';
import {signalStation} from '../modules/hybrid/station.js';
import {PREVIEW_KEY,saveFile} from '../modules/hybrid/local-files.js';
import {FoundryDocument} from './document.js';
import {surveyScene} from '../modules/sdk/survey.js';
import {FloorPlan} from './plan.js';

const $=id=>document.getElementById(id),orbit=new OrbitCamera();
let initial=signalStation(),openMessage='';
if(new URLSearchParams(location.search).get('resume')==='1'){
  try{initial=readScene(sessionStorage.getItem(PREVIEW_KEY));}catch(e){openMessage=e.message;}
}
const doc=new FoundryDocument(initial);
const preview=$('preview'),plan=new FloorPlan($('plan'),mapAction);
let view,paths=[],revision=0,importToken=0;
const notify=message=>{$('status').textContent=message;};
const selectedInstance=()=>doc.scene.instances.find(i=>i.id===$('placed').value);
const asset=()=>doc.scene.assets.find(a=>a.id===$('asset').value);
const material=()=>doc.scene.materials.find(m=>m.id===$('material').value);
const index=()=>Number($('part-index').value)-1;
const part=()=>asset()?.[$('part').value][index()];
const hex=rgb=>'#'+rgb.slice(0,3).map(v=>Math.round(255*v).toString(16).padStart(2,'0')).join('');
const rgb=input=>[1,3,5].map(i=>parseInt(input.value.slice(i,i+2),16)/255);
function triplet(id,n){
  const values=$(id).value.trim().split(/[\s,]+/).map(Number);
  if(values.length!==n||!values.every(Number.isFinite))throw Error('Enter '+n+' numbers for '+id);
  return values;
}
function value(id){const n=$(id).valueAsNumber;if(!Number.isFinite(n))throw Error('Enter a number for '+id);return n;}
function nextId(rows,prefix){let n=1;while(rows.some(r=>r.id===prefix+'-'+n))n++;return prefix+'-'+n;}
function options(id,rows,pick){
  const select=$(id),old=pick??select.value;
  select.replaceChildren(...rows.map(r=>new Option(r.id,r.id)));
  if(rows.some(r=>r.id===old))select.value=old;
}
function placement(){
  const i=selectedInstance();if(!i)return;
  ['x','y','z'].forEach((k,n)=>{$(k).value=i.at[n];});$('turn').value=i.turn;$('size').value=i.scale;
}
function color(){
  const m=material();$('material-id').value=m?.id??'';
  if(m)$('rgb').value=hex(m.rgb);
}
function partFields(){
  const a=asset();$('asset-id').value=a?.id??'';if(!a)return;
  const rows=a[$('part').value];$('part-index').max=Math.max(1,rows.length);
  $('part-index').value=Math.max(1,Math.min(rows.length,Math.floor(Number($('part-index').value)||1)));
  const p=part();if(!p)return;
  $('center').value=p.center.join(', ');$('extent').value=(p.size??p.scale).join(', ');
  if(p.material){$('material').value=p.material;color();}
  else{$('rotation').value=p.rotation.join(', ');$('ink').value=hex(p.rgba);$('alpha').value=p.rgba[3];}
}
function frame(){
  const {grid}=doc.scene,[w,h]=grid.size.map(v=>v*grid.cell);
  orbit.target=[grid.origin[0]+w/2,1,grid.origin[1]+h/2];orbit.distance=Math.max(w,h)*1.25;orbit.pitch=-.58;
}
function draw(){if(view){const p=orbit.pose();view.draw(p.position,p.orientation,$('mode').value);}}
function drawPlan(){plan.draw(doc.world,paths,$('placed').value);}
function refresh(pick={}){
  const s=doc.scene;$('name').value=s.name;
  $('origin').value=s.grid.origin.join(', ');$('dimensions').value=s.grid.size.join(', ');$('cell').value=s.grid.cell;$('yaw').value=s.yaw*180/Math.PI;
  options('placed',s.instances,pick.placed);options('asset',s.assets,pick.asset);options('material',s.materials,pick.material);
  placement();partFields();if(pick.material)$('material').value=pick.material;color();
  const survey=surveyScene(s);
  paths=survey.legs.map(leg=>leg.path);
  $('survey').textContent=survey.legs.map(({to,distance,blocker})=>
    to+' · '+(distance===null?'unreachable':distance.toFixed(1)+' m')+
    (blocker?' · view blocked by '+blocker:' · clear view')).join(' / ');
  $('route').textContent=paths.every(p=>p.length)?'Route connected':'Route interrupted';
  $('counts').textContent=doc.world.boxes.length+' boxes · '+doc.world.splats.length+' splats';
  $('undo').disabled=!doc.canUndo;
  view?.setScene(s);drawPlan();draw();
}
function change(what,edit,pick){
  try{doc.edit(edit);revision++;refresh(pick);notify(what);return true;}
  catch(error){notify(error.message);return false;}
}
function setupView(){try{view=new HybridView(preview,doc.scene);draw();}catch(e){notify(e.message);}}
function mapAction(p){
  const kind=$('tool').value;
  if(kind==='select'){
    const nearest=[...doc.scene.instances].sort((a,b)=>Math.hypot(a.at[0]-p[0],a.at[2]-p[1])-Math.hypot(b.at[0]-p[0],b.at[2]-p[1]))[0];
    const hit=doc.world.boxes.filter(b=>b.max[1]>0&&b.min[1]<1.8&&p[0]>=b.min[0]&&p[0]<=b.max[0]&&p[1]>=b.min[2]&&p[1]<=b.max[2])
      .sort((a,b)=>a.size[0]*a.size[2]-b.size[0]*b.size[2])[0];
    const nearHandle=nearest&&Math.hypot(nearest.at[0]-p[0],nearest.at[2]-p[1])<=.5;
    const selected=nearHandle?nearest.id:(hit?.instance??nearest?.id);
    if(selected){$('placed').value=selected;placement();drawPlan();}return;
  }
  if(kind==='place'){addInstance(p);return;}
  change('Updated '+kind,s=>{
    if(kind==='move'){const i=s.instances.find(v=>v.id===$('placed').value);if(!i)throw Error('Select an instance');i.at=[p[0],i.at[1],p[1]];}
    else if(kind==='relay')s.relays.push(p);
    else if(kind==='remove-relay'){
      if(!s.relays.length)throw Error('No relays to remove');
      const d=s.relays.map(v=>Math.hypot(v[0]-p[0],v[1]-p[1]));s.relays.splice(d.indexOf(Math.min(...d)),1);
    }else s[kind]=p;
  });
}
function addInstance(p){
  const id=nextId(doc.scene.instances,'placement');
  change('Placed '+id,s=>{if(!asset())throw Error('Create an asset first');
    s.instances.push({id,asset:asset().id,at:[p[0],value('y'),p[1]],turn:Number($('turn').value),scale:value('size')});
  },{placed:id});
}
$('placed').onchange=()=>{placement();drawPlan();};$('asset').onchange=()=>{$('part-index').value=1;partFields();};
$('material').onchange=color;$('part').onchange=partFields;$('part-index').onchange=partFields;
$('apply-level').onclick=()=>change('Level updated',s=>{s.name=$('name').value;s.grid={origin:triplet('origin',2),size:triplet('dimensions',2),cell:value('cell')};s.yaw=value('yaw')*Math.PI/180;
  const i=s.instances.find(v=>v.id===$('placed').value);if(i){i.at=['x','y','z'].map(value);i.turn=Number($('turn').value);i.scale=value('size');}});
$('add-instance').onclick=()=>guard(()=>addInstance([value('x'),value('z')]));
$('remove-instance').onclick=()=>change('Instance removed',s=>{if(!selectedInstance())throw Error('Select an instance');s.instances=s.instances.filter(i=>i.id!==$('placed').value);});
$('mark').onclick=()=>guard(()=>mapAction([value('x'),value('z')]));
$('paint').onclick=()=>change('Material updated',s=>{const m=s.materials.find(m=>m.id===$('material').value);if(!m)throw Error('Select a material');const old=m.id;m.rgb=rgb($('rgb'));m.id=$('material-id').value;
  for(const a of s.assets)for(const b of a.boxes)if(b.material===old)b.material=m.id;
},{material:$('material-id').value});
$('new-material').onclick=()=>{const id=nextId(doc.scene.materials,'finish');change('Added '+id,s=>s.materials.push({id,rgb:rgb($('rgb'))}),{material:id});};
$('new-asset').onclick=()=>{const id=nextId(doc.scene.assets,'asset');change('Added '+id,s=>s.assets.push({id,boxes:[],splats:[]}),{asset:id});};
$('drop-material').onclick=()=>change('Material removed',s=>{s.materials=s.materials.filter(m=>m.id!==$('material').value);});
$('rename-asset').onclick=()=>change('Asset renamed',s=>{
  const old=asset()?.id,a=s.assets.find(v=>v.id===old);if(!a)throw Error('Select an asset');
  a.id=$('asset-id').value;for(const i of s.instances)if(i.asset===old)i.asset=a.id;
},{asset:$('asset-id').value});
$('drop-asset').onclick=()=>change('Asset removed',s=>{s.assets=s.assets.filter(a=>a.id!==$('asset').value);});
function editPart(kind,action){
  const a=asset();if(!a){notify('Select an asset');return;}
  const n=action==='add'?a[kind].length:index();
  change('Updated '+a.id,s=>{
    const rows=s.assets.find(v=>v.id===a.id)[kind];
    if(action!=='add'&&!rows[n])throw Error('Select an existing part');
    if(action==='remove')rows.splice(n,1);
    else{
      const center=triplet('center',3),size=triplet('extent',3);
      rows[n]=kind==='boxes'?{center,size,material:$('material').value}:
        {center,scale:size,rotation:triplet('rotation',4),rgba:[...rgb($('ink')),value('alpha')]};
    }
  });
  if(doc.scene.assets.find(v=>v.id===a.id)!==a){$('part').value=kind;$('part-index').value=n+1;partFields();}
}
$('apply-part').onclick=()=>editPart($('part').value,'set');$('remove-part').onclick=()=>editPart($('part').value,'remove');
$('add-box').onclick=()=>editPart('boxes','add');$('add-splat').onclick=()=>editPart('splats','add');
function guard(action){try{action();}catch(e){notify(e.message);}}
$('undo').onclick=()=>guard(()=>{if(doc.undo()){revision++;refresh();notify('Previous revision restored');}});
$('blank').onclick=()=>guard(()=>{
  doc.replace({format:doc.scene.format,name:'Untitled station',grid:{origin:[-8,-8],size:[16,16],cell:1},
    spawn:[0,5],yaw:0,relays:[[0,0]],exit:[0,-5],materials:[{id:'steel',rgb:[.33,.46,.49]}],
    assets:[{id:'block',boxes:[{center:[0,.5,0],size:[1,1,1],material:'steel'}],splats:[]}],instances:[]});
  revision++;frame();refresh();notify('New level created');
});
$('save').onclick=()=>saveFile('fpsjs-scene.json',JSON.stringify(doc.scene));
$('export-cloud').onclick=()=>guard(()=>{const a=asset();if(!a)throw Error('Select an asset');saveFile(a.id+'.splat',writeSplat(a.splats),'application/octet-stream');});
$('play').onclick=()=>guard(()=>{if(paths.some(p=>!p.length))throw Error('Connect the start, relays and extraction before play');
  sessionStorage.setItem(PREVIEW_KEY,JSON.stringify(doc.scene));location.assign('../demos/revolution/?source=foundry');});
async function openFile(e,cloud){
  const token=++importToken,atRevision=revision,file=e.target.files[0],format=$('source').value;e.target.value='';if(!file)return;
  try{
    const limit=cloud?SPLAT_LIMIT*SPLAT_BYTES:LIMITS.bytes;
    if(file.size>limit)throw RangeError('File exceeds the import budget');
    const data=cloud?readSplat(await file.arrayBuffer()):await file.text();
    let scene;
    if(!cloud){
      if(format==='scene')scene=readScene(data);
      else if(format==='after')scene=(await import('../modules/interop/after-zero.js')).fromAfterSector(boundedJSON(data,limit));
      else scene=(await import('../modules/interop/boomer.js')).fromBoomerArena(boundedJSON(data,limit));
    }
    if(token!==importToken||atRevision!==revision)return;
    if(cloud){
      const id=nextId(doc.scene.assets,'cloud');
      if(change('Imported '+id,s=>s.assets.push({id,boxes:[],splats:data}),{asset:id})){
        $('part').value='splats';$('part-index').value=1;partFields();
      }
    }else{doc.replace(scene);revision++;frame();refresh();notify('Opened '+doc.scene.name);}
  }catch(error){if(token===importToken&&atRevision===revision)notify(error.message);}
}
$('open').onchange=e=>openFile(e,false);$('cloud').onchange=e=>openFile(e,true);
$('source').onchange=()=>{importToken++;};$('mode').onchange=draw;$('frame').onclick=()=>{frame();draw();};
preview.addEventListener('webglcontextlost',e=>{e.preventDefault();view?.dispose();view=null;notify('Graphics context lost. Floor plan is available.');});
preview.addEventListener('webglcontextrestored',()=>{setupView();if(view)notify('Preview restored');});
orbit.attach(preview,draw);frame();setupView();refresh();
if(openMessage)notify(openMessage);
new ResizeObserver(draw).observe(preview);new ResizeObserver(drawPlan).observe($('plan'));
window.addEventListener('pagehide',e=>{if(!e.persisted){importToken++;orbit.detach();view?.dispose();view=null;}});
