// SPDX-License-Identifier: Apache-2.0
// Run in real Chromium at the packaged site origin. Return measured values to
// the smoke receipt and throw on a failed contract before recording success.
async () => {
  const {SpatialMixer,AUDIO_LIMITS}=await import('/modules/acoustic/mixer.js');
  const {BloomComposite,MAX_SCENE_EDGE}=await import('/modules/fx/composite.js');
  const {Renderer}=await import('/vendor/vanillajs/modules/render-webgl/index.js');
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
