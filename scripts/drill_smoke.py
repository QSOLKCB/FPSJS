"""Exercise the packaged relay drill, context restoration and optional feature fallbacks."""
import json


def check_drill(page, origin, out):
    page.set_viewport_size({"width": 720, "height": 480})
    page.get_by_role("link", name="Enter Relay Drill").click()
    page.wait_for_function("document.querySelector('#view').dataset.fx === 'bloom'")
    assert page.locator("#heading").inner_text() == "RELAY DRILL"
    page.evaluate("""() => {
        const gl=document.querySelector('#view').getContext('webgl');
        window.loss=gl.getExtension('WEBGL_lose_context');
        window.loss.loseContext();
    }""")
    page.wait_for_function("document.querySelector('#view').dataset.renderer === 'lost'")
    assert page.locator("#fallback").is_disabled()
    page.evaluate("window.loss.restoreContext()")
    page.wait_for_function("document.querySelector('#view').dataset.renderer === 'ready'")
    assert page.locator("#view").get_attribute("data-fx") == "bloom"
    assert page.locator("#overlay").is_visible()

    page.locator("#sound").check()
    page.evaluate("""async () => {
        const {SpatialMixer}=await import('/modules/acoustic/mixer.js');
        const play=SpatialMixer.prototype.play;
        window.drillCues=new Set();
        SpatialMixer.prototype.play=function(name,point){
            const started=play.call(this,name,point);
            if(started)window.drillCues.add(name);
            return started;
        };
    }""")
    page.locator("#fallback").click()
    page.locator("#overlay").wait_for(state="hidden")
    page.wait_for_function("document.querySelector('#view').dataset.audio === 'on'")
    page.keyboard.press("f")
    page.wait_for_function("document.querySelector('#relay-status').textContent.includes('in transit')")
    page.wait_for_function("document.querySelector('#relay-status').textContent.startsWith('Relays: 1')",
                           timeout=30000)
    page.screenshot(path=str(out / "relay-drill.png"))
    for key, material in (("w", "steel"), ("a", "stone")):
        page.keyboard.down(key)
        try:
            page.wait_for_function("(m) => window.drillCues.has(m)", arg=material)
        finally:
            page.keyboard.up(key)
    cues = page.evaluate("Array.from(window.drillCues).sort()")
    assert {"relay", "shot", "impact", "steel", "stone"} <= set(cues), cues
    page.keyboard.press("Escape")
    with page.expect_download() as download:
        page.locator("#save").click()
    replay = out / "relay-drill.json"
    download.value.save_as(str(replay))
    tape = json.loads(replay.read_text())
    assert tape["format"] == "fpsjs.relay-drill.v1"
    result = tape["result"]
    assert result["encounter"]["deliveries"] >= 1
    starts = [[0, 0, -9], [-4, 0, -15], [4, 0, -19]]
    assert any(a["position"] != start for a, start in zip(result["encounter"]["agents"], starts, strict=True))
    page.locator("#load").set_input_files(str(replay))
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('Verified:')")
    page.locator("#restart").click()
    assert page.locator("#relay-status").inner_text() == "Relays: 0 · patrolling"
    assert page.locator("#heading").inner_text() == "RELAY DRILL"

    # Force only the optional framebuffer and audio facilities to be unavailable.
    # The same packaged play controls, scoring and input remain usable.
    page.add_init_script("""(() => {
        Object.defineProperty(window,'AudioContext',{value:undefined});
        Object.defineProperty(window,'webkitAudioContext',{value:undefined});
        WebGLRenderingContext.prototype.checkFramebufferStatus=function(){return this.FRAMEBUFFER_UNSUPPORTED;};
    })()""")
    page.goto(origin + "/demos/proving-ground/")
    page.wait_for_function("document.querySelector('#view').dataset.fx === 'direct'")
    page.locator("#sound").check()
    page.locator("#fallback").click()
    page.locator("#overlay").wait_for(state="hidden")
    page.keyboard.press("f")
    page.wait_for_function("document.querySelector('#score').textContent === 'Hits: 1 / Shots: 1'")
    page.keyboard.press("Escape")
    assert "unavailable" in page.locator("#fx-status").inner_text()
    assert "unavailable" in page.locator("#sound-status").inner_text()
    return {"replayTicks": result["tick"], "deliveries": result["encounter"]["deliveries"], "cues": cues,
            "restored": True, "directRenderingAndSilentPlay": True}
