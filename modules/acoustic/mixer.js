// SPDX-License-Identifier: Apache-2.0
// Original offline-synthesised mono cues. Keep wall-clock scheduling entirely
// inside Web Audio. Listener and source positions use the game's +Y up, -Z forward.
export const AUDIO_LIMITS=Object.freeze({voices:12,tailSeconds:.28,impulseFrames:32768,cueFrames:32768});
const sounds=Object.freeze({
  stone:{hz:96,ring:0,noise:.78,seconds:.095},
  steel:{hz:218,ring:855,noise:.26,seconds:.15},
  timber:{hz:138,ring:295,noise:.44,seconds:.11},
  shot:{hz:72,ring:0,noise:.88,seconds:.18},
  impact:{hz:365,ring:1040,noise:.46,seconds:.13},
  relay:{hz:580,ring:870,noise:.04,seconds:.17}
});

function noiseGenerator(){
  let state=0x67452301;
  return ()=>{
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    return state/2147483648-1;
  };
}
function cue(context,{hz,ring,noise,seconds}){
  const rate=context.sampleRate,frames=Math.min(AUDIO_LIMITS.cueFrames,Math.floor(seconds*rate));
  const buffer=context.createBuffer(1,frames,rate),data=buffer.getChannelData(0);
  const nextNoise=noiseGenerator();
  for(let i=0;i<frames;i++){
    const t=i/rate,phase=2*Math.PI*t;
    const tone=Math.sin(phase*hz)+.35*Math.sin(phase*ring);
    const envelope=Math.min(t/.002,1)*Math.exp(-6*i/frames)*(1-i/frames);
    data[i]=(.55*(1-noise)*tone+noise*nextNoise())*envelope;
  }
  return buffer;
}
function roomImpulse(context){
  const rate=context.sampleRate,frames=Math.min(AUDIO_LIMITS.impulseFrames,Math.floor(AUDIO_LIMITS.tailSeconds*rate));
  const buffer=context.createBuffer(1,frames,rate),data=buffer.getChannelData(0);
  const nextNoise=noiseGenerator();
  for(let i=Math.floor(.016*rate);i<frames;i++){
    data[i]=nextNoise()*Math.exp(-4*i/frames)*(1-i/frames);
  }
  return buffer;
}
function position(node,x,y,z){
  if(node.positionX){
    node.positionX.value=x;node.positionY.value=y;node.positionZ.value=z;
  }else{node.setPosition(x,y,z);}
}

export class SpatialMixer {
  constructor(context){
    this.context=context;
    this.voices=new Set();
    this.buffers=new Map(Object.entries(sounds).map(([name,spec])=>[name,cue(context,spec)]));
    this.impulse=roomImpulse(context);
    this.output=context.createGain();this.output.gain.value=.5;
    this.wet=context.createGain();this.wet.gain.value=.24;
    // Mix both attenuated ears into the diffuse room send. The direct path
    // keeps its stereo image and either side of the listener excites the room.
    this.send=context.createGain();this.send.channelCount=1;this.send.channelCountMode='explicit';
    this.wet.connect(this.output);this.output.connect(context.destination);
    this.reverb=null;this.disposed=false;
  }
  activate(){
    if(this.disposed||this.reverb)return;
    this.reverb=this.context.createConvolver();
    this.reverb.buffer=this.impulse;this.send.connect(this.reverb);this.reverb.connect(this.wet);
  }
  listen(origin,aim){
    const listener=this.context.listener,[x,y,z]=aim.direction;
    const upX=Math.sin(aim.yaw)*Math.sin(aim.pitch),upY=Math.cos(aim.pitch),upZ=Math.cos(aim.yaw)*Math.sin(aim.pitch);
    position(listener,...origin);
    if(listener.forwardX){
      listener.forwardX.value=x;listener.forwardY.value=y;listener.forwardZ.value=z;
      listener.upX.value=upX;listener.upY.value=upY;listener.upZ.value=upZ;
    }else{listener.setOrientation(x,y,z,upX,upY,upZ);}
  }
  play(name,point){
    const buffer=this.buffers.get(name);
    if(!this.reverb||!buffer||this.voices.size>=AUDIO_LIMITS.voices)return false;
    const source=this.context.createBufferSource(),pan=this.context.createPanner();
    const voice={source,pan};
    try{
      source.buffer=buffer;
      pan.panningModel='equalpower';pan.distanceModel='inverse';
      pan.refDistance=1;pan.maxDistance=32;pan.rolloffFactor=1;
      position(pan,...point);
      source.connect(pan);pan.connect(this.output);pan.connect(this.send);
      source.onended=()=>this.release(voice);
      this.voices.add(voice);source.start();
      return true;
    }catch(error){this.release(voice);throw error;}
  }
  release(voice){
    voice.source.onended=null;voice.source.disconnect();voice.pan.disconnect();
    this.voices.delete(voice);
  }
  silence(){
    for(const voice of this.voices){voice.source.stop();this.release(voice);}
    // Drop the previous room's convolution history, even on instant resume.
    this.send.disconnect();this.reverb?.disconnect();this.reverb=null;
  }
  dispose(){
    this.silence();this.wet.disconnect();this.output.disconnect();
    this.buffers.clear();this.impulse=null;this.disposed=true;
  }
}
