#!/usr/bin/env python3
"""Actual packaged local browser interaction; requires development-only Playwright."""
import argparse
import functools
import http.server
import json
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from drill_smoke import check_drill
from sdk_smoke import check_sdk


def exercise_basin(page, origin, out):
    page.goto(origin + "/")
    page.get_by_role("link", name="Enter Relay Basin").click()
    page.wait_for_function("document.querySelector('#view').dataset.renderer === 'ready'")
    assert page.locator("#heading").inner_text() == "RELAY BASIN"
    page.locator("#fx").uncheck()  # Isolate retained course geometry from streamed impact vertices.
    pixels = Path(__file__).with_name("scene_pixels.js").read_text(encoding="utf-8")
    before = page.evaluate("window.__fpsjsUploads")
    assert before == {"bufferData": 7, "bufferSubData": 4}, before
    first = page.evaluate(pixels)
    for key in ("modelPixels", "regionPixels", "terrainPixels"):
        assert first[key] > 0, first
    assert first["repeatPixels"] == 0, first
    # The larger course has its own baked atlas and shadow volume.
    page.locator("#profile").select_option("shadow")
    assert page.locator("#profile").input_value() == "shadow"
    assert page.evaluate(pixels)["regionPixels"] > 0
    page.locator("#profile").select_option("baked")
    assert page.locator("#profile").input_value() == "baked"
    page.locator("#model").select_option("fork")
    page.locator("#detail").select_option("fine")
    page.locator("#regions").check()
    page.get_by_role("button", name="Play without capture").click()
    page.locator("#overlay").wait_for(state="hidden")
    page.keyboard.press("f")
    page.wait_for_function("document.querySelector('#score').textContent === 'Hits: 1 / Shots: 1'")
    page.keyboard.down("q")
    page.wait_for_timeout(240)
    page.keyboard.up("q")
    page.screenshot(path=str(out / "relay-basin.png"))
    page.keyboard.press("Escape")
    page.locator("#overlay").wait_for(state="visible")
    with page.expect_download() as download:
        page.get_by_role("button", name="Save replay").click()
    replay = out / "relay-basin-replay.json"
    download.value.save_as(str(replay))
    assert json.loads(replay.read_text())["format"] == "fpsjs.relay-basin.v2"
    page.locator("#load").set_input_files(str(replay))
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('Verified:')")
    page.get_by_role("button", name="Restart").click()
    assert page.evaluate("window.__fpsjsUploads") == before, "geometry uploaded during play or restart"
    page.evaluate("""() => {
        const gl=document.querySelector('#view').getContext('webgl');
        window.__sceneLoss=gl.getExtension('WEBGL_lose_context');
        if (!window.__sceneLoss) throw Error('required context-loss fixture unavailable');
        window.__sceneLoss.loseContext();
    }""")
    page.wait_for_function("document.querySelector('#view').dataset.renderer === 'lost'")
    assert page.get_by_role("button", name="Play without capture").is_disabled()
    page.evaluate("window.__sceneLoss.restoreContext()")
    page.wait_for_function("document.querySelector('#view').dataset.renderer === 'ready'")
    assert page.locator("#overlay").is_visible()
    assert page.locator("#model").input_value() == "fork"
    assert page.locator("#detail").input_value() == "fine"
    assert page.locator("#regions").is_checked()
    assert page.evaluate(pixels) == first, "different output after GL restoration"
    assert page.evaluate("window.__fpsjsUploads") == {"bufferData": 11, "bufferSubData": 8}
    page.goto(origin + "/demos/proving-ground/")
    page.locator("#load").set_input_files(str(replay))
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('Verified:')")
    return {"pixels": first, "uploadsBeforeLoss": before, "contextRestored": True,
            "crossCourseReplayVerified": True}


def run(site, out):
    out.mkdir(parents=True, exist_ok=False)
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(site))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f"http://127.0.0.1:{server.server_port}"
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                                                  "--disable-back-forward-cache"])
                page = browser.new_page(viewport={"width": 960, "height": 540}, accept_downloads=True)
                # Instrument real GL calls before application code loads.
                # Counters survive the actual same-origin navigation.
                page.add_init_script("""(() => {
                    const counts = Object.create(null);
                    for (const name of ['createBuffer','deleteBuffer','createProgram','deleteProgram','createTexture','deleteTexture',
                                        'createFramebuffer','deleteFramebuffer','createRenderbuffer','deleteRenderbuffer']) {
                        counts[name] = 0;
                        const original = WebGLRenderingContext.prototype[name];
                        WebGLRenderingContext.prototype[name] = function(...args) {
                            const result = original.apply(this,args);
                            counts[name]++;
                            return result;
                        };
                    }
                    const uploads = {bufferData:0,bufferSubData:0};
                    for (const key of Object.keys(uploads)) {
                        const original = WebGLRenderingContext.prototype[key];
                        WebGLRenderingContext.prototype[key] = function(...args) {
                            uploads[key]++;
                            return original.apply(this,args);
                        };
                    }
                    window.__fpsjsUploads = uploads;
                    window.__fpsjsGLCounts = counts;
                    window.__fpsjsCueStarts = 0;
                    const start = AudioBufferSourceNode.prototype.start;
                    AudioBufferSourceNode.prototype.start = function(...args) {
                        const result = start.apply(this,args);
                        window.__fpsjsCueStarts++;
                        return result;
                    };

                })()""")
                errors = []
                external = []
                page.on("pageerror", lambda err: errors.append(str(err)))
                page.on("console", lambda msg: print(f"browser {msg.type}: {msg.text}", flush=True) if msg.type == "error" else None)
                def route(request):
                    if request.request.url.startswith(origin + "/"):
                        request.continue_()
                    else:
                        external.append(request.request.url)
                        request.abort()
                page.route("**/*", route)
                page.goto(origin + "/")
                page.evaluate("sessionStorage.clear()")
                page.get_by_text("Enter Proving Ground").click()
                page.wait_for_load_state("load")
                try:
                    page.wait_for_function("document.querySelector('#view').dataset.renderer === 'ready'", timeout=10000)
                    page.evaluate("""() => {
                        if (!window.__fpsjsGLCounts) throw new Error('GL instrumentation missing');
                        addEventListener('pagehide', e => {
                            sessionStorage.setItem('fpsjs-cleanup', JSON.stringify({
                                ...window.__fpsjsGLCounts, persisted: String(e.persisted)
                            }));
                        });
                    }""")
                    assert page.locator("#view").get_attribute("data-fx") == "bloom"
                    page.locator("#fx").uncheck()
                    assert page.locator("#view").get_attribute("data-fx") == "classic"
                    page.locator("#fx").check()
                    page.locator("#sound").check()
                    assert page.locator("#profile").input_value() == "baked"
                    for value in ("lit", "shadow", "baked"):
                        page.locator("#profile").select_option(value)
                        assert page.locator("#profile").input_value() == value
                        assert page.evaluate("document.querySelector('canvas').getContext('webgl').getError()") == 0
                    page.locator("#profile").select_option("flat")
                    assert page.locator("#profile-name").inner_text() == "Flat colour"
                    page.get_by_role("button", name="Play without capture").click()
                    page.locator("#overlay").wait_for(state="hidden", timeout=10000)
                except Exception:
                    print("Startup diagnostics:", page.evaluate("""() => ({
                        status: document.querySelector('#status')?.textContent,
                        renderer: document.querySelector('#view')?.dataset.renderer,
                        focused: document.hasFocus(), hidden: document.hidden,
                        counts: window.__fpsjsGLCounts
                    })"""), "page errors:", errors, flush=True)
                    page.screenshot(path=str(out / "startup-failure.png"))
                    raise
                page.wait_for_function("document.querySelector('#view').dataset.audio === 'on'")
                page.keyboard.press("v")
                assert page.locator("#profile-name").inner_text() == "Procedural materials"
                page.wait_for_timeout(150)
                assert page.locator("#score").inner_text() == "Hits: 0 / Shots: 0"
                page.keyboard.press("f")
                page.wait_for_function("document.querySelector('#score').textContent === 'Hits: 1 / Shots: 1'")
                cue_starts = page.evaluate("window.__fpsjsCueStarts")
                assert cue_starts == 2
                page.screenshot(path=str(out / "range.png"))
                page.keyboard.press("Escape")
                page.locator("#overlay").wait_for(state="visible")
                with page.expect_download() as d:
                    page.get_by_role("button", name="Save replay").click()
                replay = out / "replay.json"
                d.value.save_as(str(replay))
                page.locator("#load").set_input_files(str(replay))
                page.wait_for_function("document.querySelector('#status').textContent.startsWith('Verified:')")
                # Control the actual file handler's async completion order.
                # A one-tick replay B must retain its verdict after older A resolves.
                race = page.evaluate("""async () => {
                    const {ProvingGround,NEUTRAL,REPLAY_FORMAT,PIN} =
                        await import('../../modules/proving-ground/index.js');
                    const make = n => {
                        const world = new ProvingGround(), events = [];
                        for(let i=0;i<n;i++){world.step();events.push(NEUTRAL);}
                        return JSON.stringify({format:REPLAY_FORMAT,pin:PIN,events,result:world.snapshot()});
                    };
                    const input = document.querySelector('#load'), status = document.querySelector('#status');
                    let finishA, finishB;
                    const a = make(0), b = make(1);
                    const invoke = (source, setter) => input.onchange({target:{
                        value:'test',files:[{size:source.length,text:()=>new Promise(setter)}]}});
                    const older = invoke(a, resolve=>finishA=resolve);
                    const newer = invoke(b, resolve=>finishB=resolve);
                    finishB(b); await newer;
                    const first = status.textContent;
                    finishA(a); await older;
                    return [first,status.textContent];
                }""")
                assert race == ["Verified: 1 ticks, 0 hits."] * 2, race

                # Hold a movement key across pause/resume. Inspect the real
                # saved command tape rather than inferring cancellation from HUD.
                page.get_by_role("button", name="Play without capture").click()
                page.locator("#overlay").wait_for(state="hidden")
                page.keyboard.down("w")
                prior = page.locator("#clock").inner_text()
                page.wait_for_function("(prior) => document.querySelector('#clock').textContent !== prior", arg=prior)
                page.keyboard.press("Escape")
                page.locator("#overlay").wait_for(state="visible")
                page.get_by_role("button", name="Play without capture").click()
                page.locator("#overlay").wait_for(state="hidden")
                page.keyboard.down("w")  # repeat while physically held
                prior = page.locator("#clock").inner_text()
                page.wait_for_function("(prior) => document.querySelector('#clock').textContent !== prior", arg=prior)
                page.keyboard.up("w")
                page.keyboard.press("Escape")
                page.locator("#overlay").wait_for(state="visible")
                with page.expect_download() as d:
                    page.get_by_role("button", name="Save replay").click()
                held_replay = out / "held-input-replay.json"
                d.value.save_as(str(held_replay))
                tape = json.loads(held_replay.read_text())
                groups = [[]]
                for event in tape["events"]:
                    if event is None:
                        groups.append([])
                    else:
                        groups[-1].append(event)
                assert len(groups) >= 4, groups
                assert any(c[1] == -1 for c in groups[-3]), "held W never entered gameplay"
                assert groups[-2] and all(c[1] == 0 for c in groups[-2]), "stale movement after resume"
                page.locator("#load").set_input_files(str(held_replay))
                page.wait_for_function("document.querySelector('#status').textContent.startsWith('Verified:')")

                # A cancellation failure must disable play/export, and one restart
                # must clear both the faulted tape and the old fault message.
                page.get_by_role("button", name="Play without capture").click()
                page.locator("#overlay").wait_for(state="hidden")
                page.evaluate("""async () => {
                    const {Combat3D}=await import('../../vendor/vanillajs/modules/combat3d/index.js');
                    const original=Combat3D.prototype.cancelTriggers;
                    try {
                        Combat3D.prototype.cancelTriggers=function(){throw Error('injected cancellation failure');};
                        window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));
                    } finally {Combat3D.prototype.cancelTriggers=original;}
                }""")
                page.locator("#overlay").wait_for(state="visible")
                assert "restart required" in page.locator("#status").inner_text()
                assert page.get_by_role("button", name="Play without capture").is_disabled()
                assert page.get_by_role("button", name="Save replay").is_disabled()
                page.get_by_role("button", name="Restart").click()
                assert page.locator("#status").inner_text() == "Fresh range. Choose a mode."
                assert page.get_by_role("button", name="Play without capture").is_enabled()
                assert page.get_by_role("button", name="Save replay").is_enabled()
                assert page.locator("#score").inner_text() == "Hits: 0 / Shots: 0"
                page.get_by_role("button", name="Play without capture").click()
                page.locator("#overlay").wait_for(state="hidden")
                page.wait_for_timeout(200)
                assert page.locator("#score").inner_text() == "Hits: 0 / Shots: 0"
                page.keyboard.press("Escape")
                # Capture is platform-dependent in headless mode. Exercise the
                # actual request, and require either confirmed capture or a
                # paused denial; never allow silent unconfirmed play.
                page.get_by_role("button", name="Capture & play").click()
                page.wait_for_function("""document.pointerLockElement === document.querySelector('#view') ||
                    document.querySelector('#status').textContent.includes('denied') ||
                    document.querySelector('#status').textContent.includes('unavailable') ||
                    document.querySelector('#status').textContent.includes('released')""")
                capture = page.evaluate("document.pointerLockElement === document.querySelector('#view')")
                if capture:
                    page.keyboard.press("Escape")
                    page.locator("#overlay").wait_for(state="visible")
                else:
                    assert page.locator("#overlay").is_visible()
                gpu = page.evaluate("""() => { const gl=document.querySelector('canvas').getContext('webgl');
                    const ext=gl.getExtension('WEBGL_debug_renderer_info');
                    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); }""")
                # Navigate away for a non-persisted pagehide, then inspect
                # WebGL resource counts recorded by the actual application.
                page.wait_for_function("document.pointerLockElement === null")
                page.goto(origin + "/")
                counts = page.evaluate("JSON.parse(sessionStorage.getItem('fpsjs-cleanup'))")
                assert counts == {"createBuffer": 7, "deleteBuffer": 7,
                                  "createProgram": 7, "deleteProgram": 7,
                                  "createTexture": 4, "deleteTexture": 4,
                                  "createFramebuffer": 2, "deleteFramebuffer": 2,
                                  "createRenderbuffer": 2, "deleteRenderbuffer": 2,
                                  "persisted": "false"}, counts
                scene = exercise_basin(page, origin, out)
                assert not errors, errors
                assert not external, external

                page.goto(origin + "/demos/proving-ground/")
                page.wait_for_function("document.querySelector('#view').dataset.renderer === 'ready'")
                # Reject an unsupported shadow framebuffer transactionally.
                page.evaluate("""() => {
                    const gl = document.querySelector('#view').getContext('webgl');
                    const check = gl.checkFramebufferStatus;
                    gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_UNSUPPORTED;
                    try {
                        const select = document.querySelector('#profile');
                        select.value = 'shadow';
                        select.dispatchEvent(new Event('change'));
                    } finally { gl.checkFramebufferStatus = check; }
                }""")
                assert page.locator("#profile").input_value() == "baked"
                assert "shadow framebuffer incomplete" in page.locator("#status").inner_text()
                assert page.locator("#fallback").is_enabled()
                page.locator("#profile").select_option("shadow")
                assert page.locator("#profile").input_value() == "shadow"
                page.evaluate("""() => {
                    const gl = document.querySelector('#view').getContext('webgl');
                    window.restoreTestContext = gl.getExtension('WEBGL_lose_context');
                    window.restoreTestContext.loseContext();
                }""")
                page.wait_for_function("document.querySelector('#view').dataset.renderer === 'lost'")
                assert page.locator("#fallback").is_disabled()
                page.evaluate("window.restoreTestContext.restoreContext()")
                page.wait_for_function("document.querySelector('#view').dataset.renderer === 'ready'")
                assert page.locator("#profile").input_value() == "shadow"
                assert page.locator("#profile-name").inner_text() == "Directional light + shadows"
                assert page.evaluate("document.querySelector('#view').getContext('webgl').getError()") == 0
                assert not errors and not external, (errors, external)

                page.goto(origin + "/")
                shadow_pixels = page.evaluate("""async () => {
                    const {GroundView} = await import('./modules/proving-ground/render.js');
                    const {ProvingGround} = await import('./modules/proving-ground/index.js');
                    const canvas = document.createElement('canvas');
                    canvas.style.cssText = 'width:480px;height:270px';
                    document.body.append(canvas);
                    const view = new GroundView(canvas);
                    const live = new ProvingGround();
                    const cleared = {...live, course:live.course, state: {...live.state, actors: live.state.actors.map(
                        a => a.id === 'target-0' ? {...a, health:0} : a)}};
                    const gl = canvas.getContext('webgl');
                    const sample = (profile, state) => {
                        view.setProfile(profile);
                        view.draw(state);
                        const pixels = new Uint8Array(canvas.width * canvas.height * 4);
                        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                        if (gl.getError() !== gl.NO_ERROR) throw Error('shadow comparison GL error');
                        return pixels;
                    };
                    try {
                        const a = sample('lit', live), b = sample('lit', cleared);
                        const c = sample('shadow', live), d = sample('shadow', cleared);
                        let receivers = 0;
                        for (let i = 0; i < a.length; i += 4) {
                            // Ignore the target silhouette. A formerly shadowed receiver
                            // must brighten when the caster disappears.
                            if (a[i] === b[i] && a[i+1] === b[i+1] && a[i+2] === b[i+2] &&
                                d[i] + d[i+1] + d[i+2] > c[i] + c[i+1] + c[i+2] + 6) receivers++;
                        }
                        return receivers;
                    } finally { view.dispose(); canvas.remove(); }
                }""")
                assert shadow_pixels > 0, "clearing a target did not release a visible cast shadow"
                assert not errors and not external, (errors, external)

                # A genuine disabled-WebGL browser must not acquire pointer lock.
                with_disabled_gl = p.chromium.launch(args=["--disable-webgl"])
                try:
                    disabled = with_disabled_gl.new_page()
                    disabled.goto(origin + "/demos/proving-ground/")
                    disabled.wait_for_function("document.querySelector('#status').textContent.includes('WebGL')")
                    message = disabled.locator("#status").inner_text()
                    assert disabled.get_by_role("button", name="Capture & play").is_disabled()
                    assert disabled.get_by_role("button", name="Play without capture").is_disabled()
                    # Even a synthetic handler call cannot bypass renderer admission.
                    disabled.evaluate("""() => {
                        document.querySelector('#start').onclick();
                        document.querySelector('#fallback').onclick();
                    }""")
                    assert disabled.evaluate("document.pointerLockElement === null")
                    assert disabled.locator("#overlay").is_visible()
                    assert disabled.locator("#status").inner_text() == message
                finally:
                    with_disabled_gl.close()
                page.goto(origin + "/")
                fixture = Path(__file__).resolve().parents[1] / "tests/browser/presentation.js"
                presentation = page.evaluate(fixture.read_text())
                drill = check_drill(page, origin, out)
                sdk = check_sdk(page, origin, out)
                assert not errors and not external, (errors, external)
                (out / "report.json").write_text(json.dumps({
                    "browser": browser.version, "renderer": gpu,
                    "pointerLockConfirmed": capture, "fallbackHit": True, "replayVerified": True,
                    "restart": True, "faultRestartClearsStatus": True, "heldInputCancelled": True, "latestReplayWins": True,
                    "unavailableWebGLCaptureBlocked": True, "shadowFallbackAndRestore": True,
                    "releasedShadowReceiverPixels": shadow_pixels, "cleanup": counts,
                    "sdk": sdk, "presentation": presentation, "relayDrill": drill, "shotAndImpactCues": cue_starts, "scene": scene, "externalRequests": external, "pageErrors": errors
                }, indent=2) + "\n")
                browser.close()
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    run(args.site.resolve(), args.out.resolve())
