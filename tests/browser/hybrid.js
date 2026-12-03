// SPDX-License-Identifier: Apache-2.0
async () => {
  const {SCENE_FORMAT,HybridView,gaussian,orientation,SPLAT_LIMIT}=await import('/modules/sdk/index.js');
  const canvas=document.createElement('canvas');
  canvas.style.cssText='width:160px;height:160px;position:fixed;left:-300px;top:0';
  document.body.append(canvas);
  const scene=(boxes,splats)=>({format:SCENE_FORMAT,name:'Depth bench',grid:{origin:[-5,-5],size:[10,10],cell:1},
    spawn:[0,3],yaw:0,relays:[],exit:[4,4],materials:[{id:'blue',rgb:[.08,.12,.85]}],
    assets:[{id:'bench',boxes,splats}],instances:[{id:'bench',asset:'bench',at:[0,0,0],turn:0,scale:1}]});
  const wall={center:[0,1,0],size:[3,3,.5],material:'blue'};
  const kernel=(z,c,scale=[.5,.5,.15])=>gaussian([0,1,z],scale,[0,0,0,1],c);
  const back=kernel(-1,[1,0,0,.8]),front=kernel(1,[0,1,0,.7]);
  const v=new HybridView(canvas,scene([wall],[back])),gl=v.renderer.gl;
  const pose=[0,1,5],q=orientation(0,0);
  const draw=(mode,p=pose,r=q)=>v.draw(p,r,mode,{markers:false});
  const pixel=(dx=0,dy=0)=>{
    const rgba=new Uint8Array(4);gl.readPixels(Math.floor(canvas.width/2)+dx,Math.floor(canvas.height/2)+dy,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
    return Array.from(rgba);
  };
  const require=(ok,msg)=>{if(!ok)throw Error(msg);};
  try{
    draw('mesh');const opaque=pixel();draw('hybrid');const behind=pixel();
    require(opaque[2]>100&&String(behind)===String(opaque),'behind splat must be occluded by opaque mesh');
    draw('splat');const isolated=pixel();require(isolated[0]>150&&isolated[2]<30,'isolated back splat');
    v.setScene(scene([wall],[back,front]));draw('hybrid');const inFront=pixel();
    require(inFront[1]>150&&inFront[2]>20&&inFront[2]<opaque[2]&&inFront[0]<25,'front splat must blend with opaque mesh');
    v.setScene(scene([],[front,back]));draw('splat');const fromSouth=pixel();
    draw('splat',[0,1,-5],orientation(Math.PI,0));const fromNorth=pixel();
    require(fromSouth[1]>fromSouth[0]&&fromNorth[0]>fromNorth[1],'depth order must reverse with the camera');

    const long=kernel(0,[1,1,1,1],[.85,.09,.09]);v.setScene(scene([],[long]));draw('splat');
    const horizontal=[pixel(18,0)[0],pixel(0,18)[0]];
    const rot=gaussian(long.center,long.scale,[0,0,Math.SQRT1_2,Math.SQRT1_2],long.rgba);
    v.setScene(scene([],[rot]));draw('splat');const vertical=[pixel(18,0)[0],pixel(0,18)[0]];
    require(horizontal[0]>horizontal[1]+75&&vertical[1]>vertical[0]+75,'projected anisotropy must rotate');

    const cloud=Array.from({length:SPLAT_LIMIT},(_,i)=>gaussian([((i%64)-31.5)*.04,1+((Math.floor(i/64)%64)-31.5)*.04,
      Math.floor(i/4096)*.1],[.016,.012,.01],[0,0,0,1],[.2,.8,1,.65]));
    v.setScene(scene([],cloud));let uploads=0;
    const upload=gl.bufferSubData.bind(gl);gl.bufferSubData=(...args)=>{uploads++;return upload(...args);};
    function measure(rotation){
      const prior=uploads,start=performance.now();draw('splat',pose,rotation);pixel();
      return {drawAndReadbackMs:performance.now()-start,visible:v.pass.count,uploads:uploads-prior};
    }
    const moved=measure(q),held=measure(q),turned=measure(orientation(.015,0));
    gl.bindBuffer(gl.ARRAY_BUFFER,v.pass.buffer);
    const bytes=gl.getBufferParameter(gl.ARRAY_BUFFER,gl.BUFFER_SIZE);
    require(bytes===SPLAT_LIMIT*6*9*4&&moved.visible===SPLAT_LIMIT,'retained cloud capacity');
    require(moved.uploads===1&&held.uploads===0&&turned.uploads===1,'fixed pose must reuse projected vertices');
    require(gl.getError()===gl.NO_ERROR,'WebGL rejected the depth bench');
    return {opaque,behind,isolated,inFront,fromSouth,fromNorth,horizontal,vertical,capacity:{bytes,moved,held,turned}};
  } finally {v.dispose();canvas.remove();}
}
