"""Exercise the shipped SDK, editor and reference game over the packaged origin."""
import json
import struct
from datetime import datetime, timezone
from pathlib import Path


def check_sdk(page, origin, out):
    def text_is(selector, fragment):
        page.wait_for_function("([s,t])=>document.querySelector(s)?.textContent.includes(t)",
                               arg=[selector, fragment], timeout=12000)

    def upload(selector, name, data):
        page.locator(selector).set_input_files({"name": name, "mimeType": "application/octet-stream", "buffer": data})

    def download(selector, name):
        with page.expect_download() as event:
            page.locator(selector).click()
        target = out / name
        event.value.save_as(str(target))
        return target

    page.goto(origin + "/")
    bench = Path(__file__).resolve().parents[1] / "tests/browser/hybrid.js"
    pixels = page.evaluate(bench.read_text(encoding="utf8"))
    page.get_by_role("link", name="Open Radiance viewer").click()
    text_is("#stats", "/ 420 splats")
    page.locator("#view").focus()
    page.keyboard.press("ArrowRight")
    page.screenshot(path=str(out / "radiance-viewer.png"))
    raw = struct.pack("<6f8B", 0, 0, 0, .25, .12, .1, 250, 180, 50, 240, 255, 128, 128, 128)
    upload("#file", "one.splat", raw)
    text_is("#stats", "1 visible / 1 splats")
    upload("#file", "bad.splat", raw[:-1])
    text_is("#status", "complete 32-byte")
    assert "1 visible / 1" in page.locator("#stats").inner_text()

    page.get_by_role("link", name="Foundry").click()
    text_is("#route", "Route connected")
    page.screenshot(path=str(out / "local-foundry.png"), full_page=True)
    assert not page.evaluate("performance.getEntriesByType('resource').some(r=>r.name.includes('/interop/'))")
    page.locator("#blank").click()
    page.locator("#name").fill("Switchyard")
    page.locator("#apply-level").click()
    page.locator("#new-material").click()
    page.locator("#material-id").fill("amber")
    page.locator("#rgb").fill("#d48b2c")
    page.locator("#paint").click()
    page.locator("#material").select_option("amber")
    page.locator("#apply-part").click()
    page.locator("#x").fill("3")
    page.locator("#y").fill("0")
    page.locator("#z").fill("2")
    page.locator("#add-instance").click()
    text_is("#counts", "1 boxes")
    upload("#cloud", "one.splat", raw)
    text_is("#status", "Imported cloud-1")
    page.locator("#x").fill("-2")
    page.locator("#add-instance").click()
    text_is("#counts", "1 splats")
    assert (download("#export-cloud", "foundry.splat")).read_bytes() == raw
    scene_path = download("#save", "foundry-scene.json")
    scene = json.loads(scene_path.read_text())
    assert scene["name"] == "Switchyard"
    assert scene["instances"][0]["at"] == [3, 0, 2]
    assert scene["assets"][0]["boxes"][0]["material"] == "amber"
    assert scene["materials"][-1]["rgb"] == [int(v, 16)/255 for v in ("d4", "8b", "2c")]
    upload("#open", "invalid.json", b'{"format":"other"}')
    text_is("#status", "expected fields")
    assert page.locator("#name").input_value() == "Switchyard"
    page.locator("#undo").click()
    text_is("#counts", "0 splats")
    page.locator("#open").set_input_files(str(scene_path))
    text_is("#status", "Opened Switchyard")

    # Exercise map placement through a real canvas click and the keyboard inspector.
    page.locator("#tool").select_option("spawn")
    page.locator("#plan").click()
    text_is("#status", "Updated spawn")
    for tool, z in [("spawn", "0"), ("exit", "-1")]:
        page.locator("#tool").select_option(tool)
        page.locator("#x").fill("0")
        page.locator("#z").fill(z)
        page.locator("#mark").click()
        text_is("#status", "Updated " + tool)
    page.locator("#play").click()
    text_is("#name", "Switchyard")
    page.locator("#play").click()
    page.keyboard.down("w")
    page.wait_for_function("Number(document.querySelector('#phase').textContent.split('tick ')[1]) >= 3")
    page.keyboard.up("w")
    page.keyboard.press("e")
    text_is("#objective", "1/1 relays")
    page.keyboard.press("e")
    text_is("#objective", "extracted")
    run = download("#save", "foundry-run.json")
    page.locator("#replay").set_input_files(str(run))
    text_is("#status", "Verified")
    page.get_by_role("link", name="Foundry").click()
    page.wait_for_function("document.querySelector('#name')?.value === 'Switchyard'")
    text_is("#route", "Route connected")
    sector = {"version": 1, "name": "Browser sector", "palette": 1,
              "tiles": [[int(x in (0, 9) or z in (0, 9)) for x in range(10)] for z in range(10)],
              "spawn": {"x": 1, "z": 1, "yaw": 0}, "exit": {"x": 7, "z": 7}, "terminals": []}
    page.locator("#source").select_option("after")
    upload("#open", "sector.json", json.dumps(sector).encode())
    text_is("#status", "Opened Browser sector")
    projected = {"pack": {"settings": {"size": 24, "title": "Browser arena"}, "spawns": {"player": [0, 0, 0]},
                          "solids": [{"center": [2, 1, 2], "size": [1, 2, 1], "color": [.6, .4, .2], "material": "wood"}]}}
    page.locator("#source").select_option("boomer")
    upload("#open", "arena.json", json.dumps(projected).encode())
    text_is("#status", "Opened Browser arena")

    page.get_by_role("link", name="Signal Station").click()
    text_is("#objective", "0/3 relays")
    # A pointer-lock request can settle after blur/context loss has paused play.
    # Delay that request deterministically and require the late lock to be released.
    capture_race = page.evaluate("""async () => {
      const canvas=document.querySelector('#view'),button=document.querySelector('#capture');
      let finish,locked=null,exits=0;
      Object.defineProperty(canvas,'requestPointerLock',{configurable:true,value:()=>new Promise(resolve=>{finish=resolve;})});
      Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>locked});
      Object.defineProperty(document,'exitPointerLock',{configurable:true,value:()=>{
        exits++;locked=null;document.dispatchEvent(new Event('pointerlockchange'));
      }});
      try {
        button.click();window.dispatchEvent(new Event('blur'));
        locked=canvas;document.dispatchEvent(new Event('pointerlockchange'));finish();
        await Promise.resolve();await Promise.resolve();
        return {exits,locked:document.pointerLockElement===canvas,
                paused:document.querySelector('#phase').textContent.startsWith('Paused')};
      } finally {
        delete canvas.requestPointerLock;delete document.pointerLockElement;delete document.exitPointerLock;
      }
    }""")
    assert capture_race == {"exits": 1, "locked": False, "paused": True}, capture_race
    page.screenshot(path=str(out / "signal-station.png"))
    page.locator("#mode").select_option("mesh")
    page.locator("#play").click()
    page.keyboard.down("w")
    page.wait_for_function("Number(document.querySelector('#phase').textContent.split('tick ')[1]) >= 6")
    page.keyboard.up("w")
    page.keyboard.press("Escape")
    tape = download("#save", "signal-run.json")
    state = json.loads(tape.read_text())["result"]
    assert state["position"][1] < 10 and state["phase"] == "running"
    page.locator("#replay").set_input_files(str(tape))
    text_is("#status", "Verified")
    page.evaluate("""() => {
      window.stationLoss=document.querySelector('#view').getContext('webgl').getExtension('WEBGL_lose_context');
      window.stationLoss.loseContext();
    }""")
    text_is("#status", "context lost")
    assert page.locator("#play").is_disabled()
    page.evaluate("stationLoss.restoreContext()")
    text_is("#status", "Graphics restored")
    restored = download("#save", "restored-signal-run.json")
    assert tape.read_bytes() == restored.read_bytes()
    # A fixed browser clock drives ordinary DOM key presses through the entire
    # shipped course. The saved run is verified by the packaged game itself.
    page.locator("#restart").click()
    page.clock.install(time=datetime(2026, 1, 1, 0, 0, tzinfo=timezone.utc))
    page.clock.pause_at(datetime(2026, 1, 1, 0, 0, 2, tzinfo=timezone.utc))
    page.locator("#play").click()
    legs = [([("a", 890), ("w", 1550)], "1/3"), ([("d", 2000), ("w", 1110)], "2/3"),
            ([("w", 1550), ("a", 1780)], "3/3"), ([("d", 670), ("w", 780)], "extracted")]
    for moves, expected in legs:
        for key, elapsed in moves:
            page.keyboard.down(key)
            page.clock.run_for(elapsed)
            page.keyboard.up(key)
        page.keyboard.press("e")
        page.clock.run_for(40)
        assert expected in page.locator("#objective").inner_text()
    page.clock.resume()
    clear = download("#save", "signal-station-clear.json")
    final_state = json.loads(clear.read_text())["result"]
    assert final_state["mask"] == 7 and final_state["phase"] == "extracted"
    page.locator("#replay").set_input_files(str(clear))
    text_is("#status", f"Verified {final_state['ticks']} ticks · extracted")
    page.screenshot(path=str(out / "signal-station-clear.png"))
    return {"referenceExtractionTicks": final_state["ticks"], "compositing": pixels, "cloudImport": True, "editorRoundTrip": True, "hostImports": 2,
            "latePointerLockReleased": True,
            "customExtractionTicks": json.loads(run.read_text())["result"]["ticks"],
            "stationReplayTicks": state["ticks"], "contextRestoredIdenticalRun": True}
