// SPDX-License-Identifier: Apache-2.0
// Run in real Chromium at the packaged site origin. Return measured values to
// the smoke receipt and throw on a failed contract before recording success.
async () => {
  const {SpatialMixer,AUDIO_LIMITS}=await import('/modules/acoustic/mixer.js');
  const {BloomComposite,MAX_SCENE_EDGE}=await import('/modules/fx/composite.js');
  const {Renderer}=await import('/vendor/vanillajs/modules/render-webgl/index.js');
  const {ProvingGround,NEUTRAL,SOLIDS}=await import('/modules/proving-ground/index.js');
  const {GroundView}=await import('/modules/proving-ground/render.js');
  const {ImpactEffects}=await import('/modules/fx/impacts.js');
  const check=(condition,message)=>{if(!condition)throw Error(message);};

  const canvas=document.createElement('canvas');
  canvas.width=64;canvas.height=64;
  const renderer=new Renderer(canvas),gl=renderer.gl,bloom=new BloomComposite(gl);
  const pixel=(x,y)=>{
    const rgba=new Uint8Array(4);
    gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
    return rgba[0];
  };
  let pixels;
  try{
    gl.clearColor(0,0,0,1);
    check(bloom.begin(),'incomplete scene target');
    gl.enable(gl.SCISSOR_TEST);gl.scissor(28,28,8,8);
    gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.disable(gl.SCISSOR_TEST);
    bloom.present(renderer);
    pixels={center:pixel(32,32),halo:pixel(26,32),dark:pixel(12,12)};
    check(pixels.center===255&&pixels.halo>pixels.dark&&pixels.dark===0,'missing additive bloom');
    canvas.width=MAX_SCENE_EDGE+128;
    check(bloom.begin()&&bloom.width===MAX_SCENE_EDGE&&bloom.height<64,'unbounded FX resize');
    bloom.present(renderer);
    check(gl.getError()===gl.NO_ERROR,'rejected WebGL draw');
  }finally{bloom.dispose();renderer.dispose();}

  const rangeCanvas=document.createElement('canvas');
  rangeCanvas.style.cssText='width:640px;height:360px';
  document.body.append(rangeCanvas);
  const view=new GroundView(rangeCanvas),rangeGL=view.renderer.gl;
  const readScene=()=>{
    const {width,height}=rangeCanvas,bytes=new Uint8Array(width*height*4);
    rangeGL.readPixels(0,0,width,height,rangeGL.RGBA,rangeGL.UNSIGNED_BYTE,bytes);
    return bytes;
  };
  try{
    const empty=new ImpactEffects();
    for(const pose of ['nearWall','farWall','head']){
      const world=new ProvingGround(),fx=new ImpactEffects(),command=[...NEUTRAL];
      const kind=pose==='head'?'head':'wall';
      command[3]=pose==='farWall'?.06:0;
      command[2]=pose==='farWall'?.1:kind==='wall'?1.1:0;command[7]=1;world.step(command);
      check(world.events.some(e=>e.type==='impact'&&e.part===kind),'missing '+kind+' contact');
      fx.step(world.events,SOLIDS);
      if(kind==='wall')for(let i=0;i<30;i++)fx.step([],SOLIDS);
      view.draw(world,undefined,empty);const before=readScene();
      rangeGL.polygonOffset(1,3); // Disabled state can retain non-default parameters.
      view.draw(world,undefined,fx);const after=readScene();
      check(!rangeGL.isEnabled(rangeGL.POLYGON_OFFSET_FILL)&&rangeGL.getParameter(rangeGL.POLYGON_OFFSET_FACTOR)===1&&
        rangeGL.getParameter(rangeGL.POLYGON_OFFSET_UNITS)===3,'polygon offset state leaked');
      if(kind==='wall'){
        const mid=(Math.floor(rangeCanvas.height/2)*rangeCanvas.width+Math.floor(rangeCanvas.width/2))*4;
        pixels[pose]={before:before[mid],after:after[mid]};
        check(after[mid]+4<before[mid],pose+' decal missing from struck face');
        check(rangeGL.getParameter(rangeGL.DEPTH_FUNC)===rangeGL.LESS,'decal depth state leaked');
        if(pose==='farWall'){
          fx.decals[0].plane-=1; // Move the north-wall decal behind opaque geometry.
          view.draw(world,undefined,fx);
          check(readScene().every((v,i)=>v===before[i]),'decal visible through nearer wall');
        }
      }else{
        let changed=0;for(let i=0;i<before.length;i+=4)if(after[i]>before[i]+4)changed++;
        pixels.sparkPixels=changed;
        check(changed>0,'missing pooled sparks in scene');
      }
    }
    check(rangeGL.getError()===rangeGL.NO_ERROR,'rejected range effects draw');
  }finally{view.dispose();rangeCanvas.remove();}

  const rate=48000;
  async function renderCue(name,point,yaw=0){
    const context=new OfflineAudioContext(2,rate/2,rate),mixer=new SpatialMixer(context);
    mixer.activate();
    mixer.listen([0,0,0],{direction:[-Math.sin(yaw),0,-Math.cos(yaw)],yaw,pitch:0});
    check(mixer.play(name,point),'cue rejected');
    const buffer=await context.startRendering();
    const energy=(channel,start,end)=>{
      let sum=0;const data=buffer.getChannelData(channel);
      for(let i=Math.floor(start*rate);i<Math.floor(end*rate);i++)sum+=data[i]*data[i];
      return sum;
    };
    const result={left:energy(0,0,.15),right:energy(1,0,.15),
      tail:energy(0,.17,.25)+energy(1,.17,.25),late:energy(0,.47,.5)+energy(1,.47,.5)};
    mixer.dispose();
    return result;
  }
  const right=await renderCue('steel',[2,0,0]),left=await renderCue('steel',[-2,0,0]);
  const far=await renderCue('steel',[12,0,0]),stone=await renderCue('stone',[2,0,0]);
  const timber=await renderCue('timber',[2,0,0]);
  const turned=await renderCue('steel',[2,0,0],Math.PI);
  check(right.right>right.left*2&&left.left>left.right*2,'source panning');
  check(far.right<right.right/4&&far.right>0,'distance attenuation');
  check(turned.left>turned.right*2,'listener orientation');
  check(right.tail>1e-8&&Math.abs(right.tail-left.tail)<right.tail*.01&&right.late===0&&left.late===0,
    'reverb symmetry or tail bound');
  check(new Set([right.right,stone.right,timber.right]).size===3,'material sounds identical');
  const context=new OfflineAudioContext(2,rate/2,rate),mixer=new SpatialMixer(context);
  mixer.activate();
  for(let i=0;i<AUDIO_LIMITS.voices;i++)check(mixer.play('shot',[1,0,0]),'early voice rejection');
  check(!mixer.play('shot',[1,0,0]),'voice budget exceeded');
  mixer.silence();
  check(mixer.voices.size===0&&!mixer.play('shot',[1,0,0]),'pause leaked voice');
  mixer.activate();
  const afterPause=await context.startRendering();
  check(afterPause.getChannelData(0).every(x=>x===0)&&afterPause.getChannelData(1).every(x=>x===0),'stale sound after resume');
  mixer.dispose();
  return {pixels,audio:{right,left,turned,far,stone,timber,voiceLimit:AUDIO_LIMITS.voices}};
}
