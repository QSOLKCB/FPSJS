// SPDX-License-Identifier: Apache-2.0
// Playwright evaluates this function on the packaged, paused course page.
// Read pixels in the same task as the real control's redraw, before swap.
() => {
  const canvas=document.querySelector('#view'), gl=canvas.getContext('webgl');
  const model=document.querySelector('#model'), detail=document.querySelector('#detail');
  const regions=document.querySelector('#regions');
  const pixels=new Uint8Array(canvas.width*canvas.height*4);
  const original=[model.value,detail.value,regions.checked];
  function frame(control) {
    control.dispatchEvent(new Event('change',{bubbles:true}));
    gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if (gl.getError()!==gl.NO_ERROR) throw Error('scene readback failed');
    return pixels.slice();
  }
  function difference(a,b) {
    let changed=0;
    for (let i=0; i<a.length; i+=4) {
      if (a[i]!==b[i] || a[i+1]!==b[i+1] || a[i+2]!==b[i+2]) changed++;
    }
    return changed;
  }
  try {
    model.value='press'; detail.value='coarse'; regions.checked=false;
    frame(regions);
    frame(detail);
    const base=frame(model);
    model.value='fork';
    const fork=frame(model);
    regions.checked=true;
    const marked=frame(regions);
    detail.value='fine';
    const fine=frame(detail);
    detail.value='coarse';
    const restored=frame(detail);
    return {modelPixels:difference(base,fork),regionPixels:difference(fork,marked),
      terrainPixels:difference(marked,fine),repeatPixels:difference(marked,restored)};
  } finally {
    [model.value,detail.value,regions.checked]=original;
    for (const control of [model,detail,regions]) control.dispatchEvent(new Event('change'));
  }
}
