// SPDX-License-Identifier: Apache-2.0
export const SPLAT_LIMIT=8192, SPLAT_BYTES=32;

// Plain numeric records: centre (metres), three standard deviations, unit
// quaternion XYZW and straight RGBA. The wire file stores rotations as WXYZ.
export function checkedVector(value,n,lo,hi,label){
  if(!Array.isArray(value)||value.length!==n)throw TypeError(label);
  const result=[];
  for(let i=0;i<n;i++){
    const v=Object.getOwnPropertyDescriptor(value,i)?.value;
    if(!Number.isFinite(v)||v<lo||v>hi)throw RangeError(label);
    result.push(v);
  }
  return Object.freeze(result);
}
export function gaussian(center,scale,rotation,rgba){
  center=checkedVector(center,3,-512,512,'Gaussian centre');
  scale=checkedVector(scale,3,.001,64,'Gaussian scale');
  rotation=checkedVector(rotation,4,-1.001,1.001,'Gaussian rotation');
  const length=Math.hypot(...rotation);
  if(length<.001)throw RangeError('zero Gaussian rotation');
  // Leave an already normalised orientation alone across JSON round trips.
  if(Math.abs(length-1)>1e-12)rotation=Object.freeze(rotation.map(v=>v/length));
  rgba=checkedVector(rgba,4,0,1,'Gaussian RGBA');
  return Object.freeze({center,scale,rotation,rgba});
}
export function cloudRecord(rows,i){
  const item=Object.getOwnPropertyDescriptor(rows,i)?.value;
  if(!item||typeof item!=='object')throw TypeError('missing Gaussian record');
  const field=k=>Object.getOwnPropertyDescriptor(item,k)?.value;
  return gaussian(field('center'),field('scale'),field('rotation'),field('rgba'));
}
export function readSplat(buffer){
  if(!(buffer instanceof ArrayBuffer)||!buffer.byteLength||buffer.byteLength%SPLAT_BYTES||
     buffer.byteLength>SPLAT_LIMIT*SPLAT_BYTES)throw RangeError('expected 1–8192 complete 32-byte splats');
  const view=new DataView(buffer),result=[];
  for(let offset=0;offset<buffer.byteLength;offset+=SPLAT_BYTES){
    const vector=start=>[0,4,8].map(i=>view.getFloat32(offset+start+i,true));
    const rgba=[24,25,26,27].map(i=>view.getUint8(offset+i)/255);
    const rotation=[29,30,31,28].map(i=>(view.getUint8(offset+i)-128)/128);
    result.push(gaussian(vector(0),vector(12),rotation,rgba));
  }
  return Object.freeze(result);
}
export function writeSplat(cloud){
  if(!Array.isArray(cloud)||!cloud.length||cloud.length>SPLAT_LIMIT)throw RangeError('splat count');
  const buffer=new ArrayBuffer(cloud.length*SPLAT_BYTES),view=new DataView(buffer);
  for(let i=0;i<cloud.length;i++){
    const {center,scale,rotation,rgba}=cloudRecord(cloud,i);
    const offset=i*SPLAT_BYTES;
    center.forEach((v,k)=>view.setFloat32(offset+4*k,v,true));
    scale.forEach((v,k)=>view.setFloat32(offset+12+4*k,v,true));
    rgba.forEach((v,k)=>view.setUint8(offset+24+k,Math.round(255*v)));
    [3,0,1,2].forEach((k,j)=>view.setUint8(offset+28+j,Math.min(255,Math.round(128+128*rotation[k]))));
  }
  return buffer;
}
