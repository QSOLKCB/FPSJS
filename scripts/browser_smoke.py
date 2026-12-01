#!/usr/bin/env python3
"""Actual packaged local browser interaction; requires development-only Playwright."""
import argparse
import functools
import http.server
import json
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright


def run(site, out):
    out.mkdir(parents=True, exist_ok=False)
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(site))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f"http://127.0.0.1:{server.server_port}"
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
                page = browser.new_page(viewport={"width": 960, "height": 540}, accept_downloads=True)
                errors = []
                external = []
                page.on("pageerror", lambda err: errors.append(str(err)))
                def route(request):
                    if request.request.url.startswith(origin + "/"):
                        request.continue_()
                    else:
                        external.append(request.request.url)
                        request.abort()
                page.route("**/*", route)
                page.goto(origin + "/")
                page.get_by_text("Enter Proving Ground").click()
                page.get_by_role("button", name="Play without capture").click()
                page.locator("#overlay").wait_for(state="hidden")
                page.wait_for_timeout(150)
                assert page.locator("#score").inner_text() == "Hits: 0 / Shots: 0"
                page.keyboard.press("f")
                page.wait_for_function("document.querySelector('#score').textContent === 'Hits: 1 / Shots: 1'")
                page.screenshot(path=str(out / "range.png"))
                page.keyboard.press("Escape")
                page.locator("#overlay").wait_for(state="visible")
                with page.expect_download() as d:
                    page.get_by_role("button", name="Save replay").click()
                replay = out / "replay.json"
                d.value.save_as(str(replay))
                page.locator("#load").set_input_files(str(replay))
                page.wait_for_function("document.querySelector('#status').textContent.startsWith('Verified:')")
                page.get_by_role("button", name="Restart").click()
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
                assert not errors, errors
                assert not external, external
                (out / "report.json").write_text(json.dumps({
                    "browser": browser.version, "renderer": gpu,
                    "pointerLockConfirmed": capture, "fallbackHit": True, "replayVerified": True,
                    "restart": True, "externalRequests": external, "pageErrors": errors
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
