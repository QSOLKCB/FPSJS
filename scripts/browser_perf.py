#!/usr/bin/env python3
"""Exact-checkout, local-only Chromium performance observatory."""
import argparse
import base64
import functools
import hashlib
import http.server
import json
import os
import platform
import subprocess
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = "11bfd6d0b35bfda89a22a957b32795055bd393976f395c82cabb09af99b05ac5"
MAX_TRACE = 32 * 1024 * 1024
PROFILE_PAIRS = (("flat", "material"), ("material", "baked"), ("material", "lit"), ("lit", "shadow"))


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def clean_head(expected=None):
    head = git("rev-parse", "HEAD^{commit}").decode().strip()
    if expected is not None and head != expected:
        raise ValueError("unexpected HEAD")
    if git("status", "--porcelain", "--untracked-files=all"):
        raise ValueError("dirty checkout")
    if git("status", "--porcelain", "--ignored", "--untracked-files=all", "--",
           "modules", "vendor", "demos", "scripts/browser_perf.py",
           "scripts/perf_metrics.py", "scripts/perf-workload.mjs", "scripts/package_site.py",
           "scripts/verify_vendor.py"):
        raise ValueError("dirty or ignored measured source")
    return head


def sha(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def trace_trial(browser, page, execute, out):
    session = browser.new_browser_cdp_session()
    completed, usage = [], []
    session.on("Tracing.tracingComplete", lambda info: completed.append(info))
    session.on("Tracing.bufferUsage", lambda info: usage.append(info.get("percentFull", 0)))
    session.send("Tracing.start", {"categories": "devtools.timeline,v8,blink.user_timing",
                                  "transferMode": "ReturnAsStream", "bufferUsageReportingInterval": 500})
    try:
        result = execute(page, "render", trace=True)
    finally:
        session.send("Tracing.end")
    deadline = time.monotonic() + 20
    while not completed and time.monotonic() < deadline:
        page.wait_for_timeout(50)
    if len(completed) != 1 or completed[0].get("dataLossOccurred") or any(x >= 1 for x in usage):
        raise ValueError("trace incomplete or buffer full")
    handle = completed[0]["stream"]
    raw = bytearray()
    try:
        while True:
            if time.monotonic() > deadline:
                raise TimeoutError("trace retrieval timed out")
            row = session.send("IO.read", {"handle": handle, "size": 65536})
            chunk = base64.b64decode(row["data"], validate=True) if row.get("base64Encoded") else row["data"].encode("utf-8")
            if len(raw) + len(chunk) > MAX_TRACE:
                raise ValueError("trace exceeds 32 MiB receipt limit")
            raw.extend(chunk)
            if row["eof"]:
                break
    finally:
        session.send("IO.close", {"handle": handle})
        session.detach()
    trace = json.loads(raw)
    from perf_metrics import gc_summary
    summary = gc_summary(trace["traceEvents"])
    (out / "trace.json").write_bytes(raw)
    return result, summary


def profile_evidence(page, url, execute, pairs, reference, gpu, out):
    from perf_metrics import distribution
    comparisons, pixels, image_names = [], {}, []
    for a, b in PROFILE_PAIRS:
        trials, deltas = [], []
        for pair in range(pairs):
            rows = {}
            for profile in ((a, b) if pair % 2 == 0 else (b, a)):
                page.goto(url)
                result = execute(page, "render", profile=profile, probe=True, save_image=profile not in pixels)
                if result["profile"] != profile or result["gpu"] != gpu or result.pop("replay") != reference:
                    raise ValueError(f"profile, renderer or replay mismatch: {profile}")
                canvas = result["canvas"]
                if (canvas["width"], canvas["height"], canvas["dpr"]) != (960, 540, 1):
                    raise ValueError("profile comparison viewport changed")
                if len(result["drawAndReadbackMs"]) != 8:
                    raise ValueError("unexpected completed draw count")
                result["drawAndReadback"] = distribution(result["drawAndReadbackMs"])
                digest = result["pixelSHA256"]
                if profile in pixels and pixels[profile] != digest:
                    raise ValueError(f"rendered pixels changed for repeated profile: {profile}")
                if profile not in pixels:
                    name = f"profile-{profile}.png"
                    (out / name).write_bytes(base64.b64decode(result.pop("png"), validate=True))
                    image_names.append(name)
                    pixels[profile] = digest
                result["pair"] = pair
                trials.append(result)
                rows[profile] = result
            if pixels[a] == pixels[b]:
                raise ValueError(f"profile comparison produced identical pixels: {a}, {b}")
            deltas.append({metric: {key: rows[b][metric][key] - rows[a][metric][key]
                                    for key in ("meanMs", "p50Ms", "p95Ms", "p99Ms")}
                           for metric in ("raf", "callback", "drawAndReadback")})
        comparisons.append({"a": a, "b": b, "trials": trials, "pairedBMinusAMs": deltas})
    return comparisons, image_names


def run(args):
    if not 30 <= args.frames <= 1200 or not 0 <= args.warmup <= 120 or args.frames + args.warmup > 1200 or not 2 <= args.pairs <= 8:
        raise ValueError("invalid frames/warmup/pairs; require 30..1200 frames, 0..120 warmup, total <=1200, 2..8 pairs")
    if not 30 <= args.trace_frames <= min(240, args.frames):
        raise ValueError("trace frames must be 30..min(240, frames)")
    head = clean_head(os.environ.get("FPSJS_EXPECTED_HEAD"))
    git("diff", "--exit-code", BASE, "--", "vendor/vanillajs")
    out = args.out.resolve()
    if out == ROOT or ROOT in out.parents:
        raise ValueError("output must be outside checkout")
    out.mkdir(parents=True, exist_ok=False)
    # Load local helpers only after provenance admission.
    from package_site import package
    from perf_metrics import frame_distribution, distribution, renderer_class, workload_events, require_trace_prefix
    from playwright.sync_api import sync_playwright
    site = out / "site"
    package(site)
    (site / "scripts").mkdir()
    (site / "scripts/perf-workload.mjs").write_bytes((ROOT / "scripts/perf-workload.mjs").read_bytes())
    # A minimal fixture page prevents unrelated game/HUD code running during trials.
    (site / "perf.html").write_text("<!doctype html><meta charset=utf-8><title>FPSJS observatory</title><body style='margin:0'></body>", encoding="utf-8")
    manifest = {p.relative_to(site).as_posix(): sha(p.read_bytes()) for p in sorted(site.rglob("*")) if p.is_file()}
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(site))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f"http://127.0.0.1:{server.server_port}"
        try:
            with sync_playwright() as p:
                flags = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if args.renderer == "swiftshader" else []
                browser = p.chromium.launch(headless=args.renderer == "swiftshader", args=flags)
                try:
                    context = browser.new_context(viewport={"width": 960, "height": 540}, device_scale_factor=1,
                                                  service_workers="block")
                    page = context.new_page()
                    external, errors = [], []
                    def route(r):
                        if r.request.url.startswith(origin + "/"):
                            r.continue_()
                        else:
                            external.append(r.request.url)
                            r.abort()
                    page.route("**/*", route)
                    page.on("pageerror", lambda e: errors.append(str(e)))
                    # Optional browser GPU metadata is descriptive, not a hardware attestation.
                    gpu_session = browser.new_browser_cdp_session()
                    try:
                        system_gpu = gpu_session.send("SystemInfo.getInfo").get("gpu")
                    finally:
                        gpu_session.detach()

                    def execute(page, mode, trace=False, profile="flat", probe=False, save_image=False):
                        frames = args.trace_frames if trace else args.frames
                        result = page.evaluate("""async config => {
                            const {runTrial}=await import('/scripts/perf-workload.mjs');
                            return await runTrial(config);
                        }""", {"mode": mode, "frames": frames, "warmup": args.warmup, "trace": trace,
                               "profile": profile, "probe": probe, "saveImage": save_image})
                        if result["ticks"] != frames + args.warmup or result["draws"] != (frames + args.warmup if mode == "render" else 0):
                            raise ValueError("unexpected workload count")
                        if len(result["intervals"]) != frames or len(result["callbackWork"]) != frames:
                            raise ValueError("unexpected sample count")
                        workload_events(result["replay"], frames + args.warmup)
                        classification = renderer_class(result["gpu"])
                        if args.renderer == "swiftshader":
                            if "swiftshader" not in (result["gpu"].get("unmaskedRenderer") or "").lower():
                                raise ValueError("SwiftShader not observed")
                        elif classification != "hardware-reported":
                            raise ValueError("native renderer not established: " + str(result["gpu"]))
                        result["rendererClass"] = classification
                        result["raf"] = frame_distribution(result["intervals"])
                        result["callback"] = distribution(result["callbackWork"])
                        return result

                    rows = []
                    for pair in range(args.pairs):
                        order = ("simulation", "render") if pair % 2 == 0 else ("render", "simulation")
                        for mode in order:
                            page.goto(origin + "/perf.html")
                            result = execute(page, mode)
                            result["pair"] = pair
                            rows.append(result)
                    # Compare full byte sequences, not just final tick or hashes.
                    reference = rows[0]["replay"]
                    if any(row["replay"] != reference for row in rows):
                        raise ValueError("A/B replay mismatch")
                    if any(row["gpu"] != rows[0]["gpu"] for row in rows):
                        raise ValueError("renderer changed during trials")
                    page.goto(origin + "/perf.html")
                    traced, gc = trace_trial(browser, page, execute, out)
                    if traced["gpu"] != rows[0]["gpu"]:
                        raise ValueError("renderer changed during trace")
                    # Trace uses a shorter workload if requested; compare event
                    # prefix and independently verified replay, not final hash.
                    require_trace_prefix(reference, traced["replay"], args.frames + args.warmup,
                                         args.trace_frames + args.warmup)
                    # Fault injection after all observations, on fresh pages.
                    # Neither negative control contributes timing or GC samples.
                    for fault, expected in (("framebuffer", "WebGL error after submissions"),
                                            ("replay", "replay does not match measured world")):
                        page.goto(origin + "/perf.html")
                        verdict = page.evaluate("""async fault => {
                            const {runTrial}=await import('/scripts/perf-workload.mjs');
                            const {GroundView}=await import('/modules/proving-ground/render.js');
                            const {ReplayLog}=await import('/modules/proving-ground/replay-log.js');
                            const {ProvingGround}=await import('/modules/proving-ground/index.js');
                            const draw=GroundView.prototype.draw,serialize=ReplayLog.prototype.serialize;
                            let gl,fb;
                            try {
                                if(fault==='framebuffer'){
                                    GroundView.prototype.draw=function(world){
                                        if(!fb){gl=this.canvas.getContext('webgl');fb=gl.createFramebuffer();}
                                        gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
                                        return draw.call(this,world);
                                    };
                                }else{
                                    const empty=new ReplayLog(new ProvingGround()).serialize();
                                    ReplayLog.prototype.serialize=()=>empty;
                                }
                                await runTrial({mode:'render',frames:30,warmup:0});
                                return 'unexpected success';
                            } catch(e){return e.message;}
                            finally {
                                GroundView.prototype.draw=draw;ReplayLog.prototype.serialize=serialize;
                                if(fb){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);}
                            }
                        }""", fault)
                        if not verdict.startswith(expected):
                            raise ValueError(f"negative control {fault}: {verdict}")
                    comparisons, image_names = [], []
                    if args.compare_profiles:
                        comparisons, image_names = profile_evidence(
                            page, origin + "/perf.html", execute, args.pairs, reference, rows[0]["gpu"], out)
                    if errors or external:
                        raise ValueError(f"browser errors={errors}; external requests={external}")
                    browser_version = browser.version
                finally:
                    browser.close()
        finally:
            server.shutdown()
            thread.join()
    for row in rows + [traced]:
        row["replaySHA256"] = sha(row.pop("replay").encode("utf-8"))
    (out / "replay.json").write_text(reference, encoding="utf-8")
    if manifest != {p.relative_to(site).as_posix(): sha(p.read_bytes()) for p in sorted(site.rglob("*")) if p.is_file()}:
        raise ValueError("packaged source changed")
    clean_head(head)
    report = {"format": "fpsjs.perf.001.v1", "head": head, "releaseReference": BASE,
              "environment": {"platform": platform.platform(), "machine": platform.machine(),
                              "python": platform.python_version(), "chromium": browser_version,
                              "rendererRequested": args.renderer, "browserFlags": flags,
                              "systemGPU": system_gpu},
              "packageSHA256": manifest, "frames": args.frames, "warmup": args.warmup,
              "pairs": args.pairs, "untracedTrials": rows,
              "tracedTrial": traced, "gc": gc, "replayParity": True,
              "profileComparisons": comparisons,
              "negativeControls": {"rejectedFramebuffer": True, "rejectedWrongReplay": True},
              "limitations": ["one deterministic simulation tick per RAF; not the live fixed-clock scheduler or full HUD",
                              "A/B isolates rendering work; not an across-release speed comparison",
                              "RAF is delivery cadence, callback duration is wall time including command submission, not GPU completion",
                              "60 Hz budget is descriptive, not an acceptance threshold",
                              "GC observation is restricted to complete named events on the marked renderer thread; no forced GC",
                              "software and hardware-reported trials are separate environments, not interchangeable",
                              "bounded trace and repeated trials; not long endurance or physical GPU attestation"]}
    write_json(out / "report.json", report)
    names = ["report.json", "replay.json", "trace.json", *image_names]
    (out / "SHA256SUMS").write_text("".join(f"{sha((out / n).read_bytes())}  {n}\n" for n in names), encoding="utf-8")
    print(json.dumps({"head": head, "renderer": rows[0]["gpu"], "trials": len(rows),
                      "gc": gc, "receipt": str(out)}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compare-profiles", action="store_true", help="run alternating drawn profile pairs and save visual probes")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--renderer", choices=("swiftshader", "native"), default="swiftshader")
    parser.add_argument("--frames", type=int, default=240)
    parser.add_argument("--warmup", type=int, default=30)
    parser.add_argument("--pairs", type=int, default=2)
    parser.add_argument("--trace-frames", type=int, default=120)
    run(parser.parse_args())
