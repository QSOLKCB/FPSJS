// SPDX-License-Identifier: Apache-2.0
import {gaussian,checkedVector,SPLAT_LIMIT} from '../radiance/splats.js';

export const SCENE_FORMAT='fpsjs.scene.v1';
export const LIMITS=Object.freeze({bytes:4*1024*1024,boxes:1600,splats:SPLAT_LIMIT,materials:64,assets:64,instances:256,relays:16});
const accepted=new WeakSet();
const freeze=Object.freeze;

export function boundedJSON(text,limit){
  if(typeof text!=='string'||text.length>limit||new TextEncoder().encode(text).length>limit)throw RangeError('JSON byte budget exceeded');
  return JSON.parse(text);
}
function record(value,keys){
  if(!value||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length||
     !keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(value,k)??{},'value')))throw TypeError('expected fields '+keys.join(', '));
  return value;
}
function list(value,max,label){
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length>max||Reflect.ownKeys(value).length!==value.length+1)throw RangeError(label+' count');
  for(let i=0;i<value.length;i++)if(!Object.hasOwn(Object.getOwnPropertyDescriptor(value,i)??{},'value'))throw TypeError(label+' entries');
  return value;
}
function id(value){
  if(typeof value!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(value))throw TypeError('expected a lowercase identifier of 1–40 characters');
  return value;
}
function unique(rows,label){
  if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('duplicate '+label+' identifier');
  return freeze(rows);
}
function number(n,lo,hi,label){
  if(!Number.isFinite(n)||n<lo||n>hi)throw RangeError(label);
  return n;
}
function vector(v,n,lo,hi,label){return checkedVector(list(v,n,label),n,lo,hi,label);}
export function admitScene(input){
  if(accepted.has(input))return input;
  const s=record(input,['format','name','grid','spawn','yaw','relays','exit','materials','assets','instances']);
  if(s.format!==SCENE_FORMAT)throw Error('unsupported FPSJS scene format');
  if(typeof s.name!=='string'||!s.name.trim()||s.name.length>80||/\b(?:[a-z][a-z0-9+.-]*:\/\/|data:|javascript:)/i.test(s.name)||/[\x00-\x1f\x7f<>]/u.test(s.name))throw TypeError('invalid scene name');
  const g=record(s.grid,['origin','size','cell']);
  const origin=vector(g.origin,2,-512,512,'grid origin'),size=vector(g.size,2,1,64,'grid dimensions');
  const cell=number(g.cell,.5,8,'grid spacing');
  if(!size.every(Number.isInteger)||origin.some((v,i)=>v+size[i]*cell>512))throw RangeError('grid extent');
  const point=p=>{
    const v=vector(p,2,-512,512,'floor position');
    if(v.some((x,i)=>x<origin[i]||x>=origin[i]+size[i]*cell))throw RangeError('floor position outside grid');
    return v;
  };
  const spawn=point(s.spawn),exit=point(s.exit),relays=freeze(list(s.relays,LIMITS.relays,'relay').map(point));
  const yaw=number(s.yaw,-Math.PI,Math.PI,'spawn yaw');
  const materials=unique(list(s.materials,LIMITS.materials,'material').map(m=>{
    record(m,['id','rgb']);return freeze({id:id(m.id),rgb:vector(m.rgb,3,0,1,'material RGB')});
  }),'material');
  const palette=new Set(materials.map(m=>m.id));
  let boxCount=0,splatCount=0;
  const assets=unique(list(s.assets,LIMITS.assets,'asset').map(a=>{
    record(a,['id','boxes','splats']);id(a.id);
    const boxes=list(a.boxes,LIMITS.boxes-boxCount,'source boxes'),splats=list(a.splats,LIMITS.splats-splatCount,'source splats');
    boxCount+=boxes.length;splatCount+=splats.length;
    return freeze({id:a.id,boxes:freeze(boxes.map(b=>{
      record(b,['center','size','material']);
      if(!palette.has(b.material))throw Error('unknown box material');
      return freeze({center:vector(b.center,3,-512,512,'box centre'),size:vector(b.size,3,.001,1024,'box size'),material:b.material});
    })),splats:freeze(splats.map(p=>{
      record(p,['center','scale','rotation','rgba']);
      for(const [k,n] of [['center',3],['scale',3],['rotation',4],['rgba',4]])list(p[k],n,k);
      return gaussian(p.center,p.scale,p.rotation,p.rgba);
    }))});
  }),'asset');
  const library=new Map(assets.map(a=>[a.id,a]));
  boxCount=0;splatCount=0;
  const instances=unique(list(s.instances,LIMITS.instances,'instance').map(i=>{
    record(i,['id','asset','at','turn','scale']);
    const a=library.get(i.asset);
    if(!a)throw Error('unknown instance asset');
    boxCount+=a.boxes.length;splatCount+=a.splats.length;
    if(boxCount>LIMITS.boxes||splatCount>LIMITS.splats)throw RangeError('instanced geometry exceeds the world budget');
    if(!Number.isInteger(i.turn)||i.turn<0||i.turn>3)throw RangeError('rotation must be 0–3 quarter turns');
    return freeze({id:id(i.id),asset:a.id,at:vector(i.at,3,-512,512,'instance position'),turn:i.turn,scale:number(i.scale,.01,16,'instance scale')});
  }),'instance');
  const result=freeze({format:SCENE_FORMAT,name:s.name.trim(),grid:freeze({origin,size,cell}),spawn,yaw,relays,exit,materials,assets,instances});
  accepted.add(result);return result;
}
export function readScene(text){return admitScene(boundedJSON(text,LIMITS.bytes));}
