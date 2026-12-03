// SPDX-License-Identifier: Apache-2.0
// Development-only browser fixture; not part of the deployed game.
import {ProvingGround,NEUTRAL,verifyReplay} from '../modules/proving-ground/index.js';
import {ReplayLog} from '../modules/proving-ground/replay-log.js';
import {GroundView} from '../modules/proving-ground/render.js';

export function fillCommand(c,i){
  c[0]=i%240<80?1:i%240<160?-1:0;
  c[1]=i%180<60?-1:i%180<120?1:0;
  c[2]=i%2?.013:-.011;c[3]=i%2?.0007:-.0006;
  c[4]=+(i%97===0);c[5]=+(i%53<12);c[6]=+(i%29<5);
  c[7]=+(i%31===0);c[8]=+(i%181===0);c[9]=+(i%67<13);
  if(i<60){c.fill(0);c[7]=+(i===2||i===24);c[8]=+(i===48);}
  return c;
}
export function validateTrial({mode,frames,warmup}){
  if(!['simulation','render'].includes(mode)||!Number.isSafeInteger(frames)||frames<30||frames>1200||
    !Number.isSafeInteger(warmup)||warmup<0||warmup>120||frames+warmup>1200)
    throw new RangeError('invalid trial bounds');
}

export async function runTrial(config){
  validateTrial(config);
  const {mode,frames,warmup,trace=false,profile='flat',probe=false,saveImage=false}=config;
  if(document.hidden)throw Error('hidden benchmark page');
  const canvas=document.createElement('canvas');
  canvas.style.cssText='display:block;width:960px;height:540px';
  document.body.replaceChildren(canvas);
  const view=new GroundView(canvas,profile),world=new ProvingGround(),tape=new ReplayLog(world),cmd=[...NEUTRAL];
  let contextLost=false;
  const lost=e=>{e.preventDefault();contextLost=true;};
  canvas.addEventListener('webglcontextlost',lost);
  const gl=canvas.getContext('webgl'),ext=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu={renderer:gl.getParameter(gl.RENDERER),vendor:gl.getParameter(gl.VENDOR),
    unmaskedRenderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,
    unmaskedVendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):null,
    version:gl.getParameter(gl.VERSION)};
  const intervals=new Float64Array(frames),work=new Float64Array(frames);
  let draws=0,raf=0,timer=0,visibilityChanged=false,previous=null;
  const visibility=()=>{visibilityChanged=true;};
  document.addEventListener('visibilitychange',visibility);
  const tick=i=>{
    if(contextLost||gl.isContextLost()||visibilityChanged||document.hidden)throw Error('invalid page lifecycle during trial');
    if(!tape.step(fillCommand(cmd,i)))throw Error('fixture ended early');
    if(i%113===112)tape.cancel();
    if(mode==='render'){view.draw(world);draws++;}
  };
  function requireNoGLError(stage){
    const error=gl.getError();
    if(error!==gl.NO_ERROR)throw Error('WebGL error '+stage+': 0x'+error.toString(16));
  }
  try{
    requireNoGLError('after setup');
    // Same number of deterministic warm-up ticks in both modes. Prime the
    // measured RAF interval with a separate callback, not a synthetic time.
    await new Promise((ok,fail)=>{
      let i=0;
      timer=setTimeout(()=>fail(Error('trial watchdog expired')),Math.max(30000,(frames+warmup)*150));
      const frame=now=>{
        try{
          if(i<warmup){tick(i++);raf=requestAnimationFrame(frame);return;}
          if(previous===null){previous=now;if(trace)performance.mark('fpsjs.perf.begin');raf=requestAnimationFrame(frame);return;}
          const k=i-warmup,start=performance.now();
          intervals[k]=now-previous;previous=now;
          tick(i++);work[k]=performance.now()-start;
          if(k+1===frames){if(trace)performance.mark('fpsjs.perf.end');ok();}
          else raf=requestAnimationFrame(frame);
        }catch(e){fail(e);}
      };
      raf=requestAnimationFrame(frame);
    });
    if(world.tick!==frames+warmup||contextLost||gl.isContextLost()||visibilityChanged||document.hidden)
      throw Error('trial incomplete');
    // Validate submissions without a GPU completion wait; all checks are
    // outside the measured callbacks. Any pending GL error rejects the trial.
    requireNoGLError('after submissions');
    const measured=JSON.stringify(world.snapshot());
    const replay=tape.serialize();
    const verified=verifyReplay(replay);
    if(verified.tick!==frames+warmup||JSON.stringify(verified)!==measured)
      throw Error('replay does not match measured world');
    const appearance = {};
    if (probe) {
      // Redraw the final pose synchronously, outside the timed callbacks, before
      // the browser can discard the default framebuffer. Include the whole scene.
      // Separate fixed-pose wall-clock experiment. Drain the queue before
      // sampling and force a single-pixel readback on each measured draw.
      const pixel = new Uint8Array(4), x = gl.drawingBufferWidth >> 1, y = gl.drawingBufferHeight >> 1;
      const drawAndRead = () => {
        view.draw(world);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        gl.finish();
      };
      const completed = [];
      drawAndRead();
      for (let i = 0; i < 8; i++) {
        const start = performance.now();
        drawAndRead();
        completed.push(performance.now() - start);
      }
      requireNoGLError('after completed draws');
      appearance.drawAndReadbackMs = completed;
      const submissions = {camera: 0, shadow: 0};
      const drawArrays = gl.drawArrays;
      gl.drawArrays = function(...args) {
        submissions[gl.getParameter(gl.FRAMEBUFFER_BINDING) ? 'shadow' : 'camera']++;
        return drawArrays.apply(this, args);
      };
      try {
        view.draw(world);
      } finally {
        gl.drawArrays = drawArrays;
      }
      // Independent draw contract for the ordinary range with debug bounds off.
      // One structural group, a backdrop and twelve ridges. Five parts per live
      // automaton. The rig has three weapon parts and four parts per glove.
      const actorParts=5*world.remaining;
      const pulses=world.state.actors.filter(actor=>actor.id!=='player' && actor.health>0 &&
        world.tick-world.impacts.get(actor.id).tick<12).length;
      const camera=14+actorParts+pulses+11+Number(world.view.flash>0);
      const shadow=profile==='shadow' ? 1+actorParts : 0;
      if (submissions.camera!==camera || submissions.shadow!==shadow)
        throw Error('unexpected visual probe draw submissions');
      appearance.submissions = submissions;
      const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      requireNoGLError('after visual probe');
      if (gl.isContextLost()) throw Error('context lost during visual probe');
      if (saveImage) appearance.png = canvas.toDataURL('image/png').split(',')[1];
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels));
      appearance.pixelSHA256 = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
    }
    return {mode,profile:view.profile,...appearance,frames,warmup,draws,ticks:world.tick,gpu,canvas:{width:canvas.width,height:canvas.height,
      cssWidth:canvas.clientWidth,cssHeight:canvas.clientHeight,dpr:devicePixelRatio},
      intervals:Array.from(intervals),callbackWork:Array.from(work),replay};
  }finally{
    clearTimeout(timer);cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',visibility);
    canvas.removeEventListener('webglcontextlost',lost);view.dispose();
  }
}
