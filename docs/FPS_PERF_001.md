# FPS-PERF-001 — Performance Observatory

v0.1.2 candidate; release reference v0.1.1 at `11bfd6d0b35bfda89a22a957b32795055bd393976f395c82cabb09af99b05ac5`. No vendor or gameplay changes.

## Experimental design

The local Chromium harness packages the exact clean checkout, verifies the pinned vendor tree, serves only loopback content and executes a deterministic Proving Ground command fixture. A/B alternates simulation + replay recording without draws and the same workload with real WebGL draws (AB, BA, repeat). Both create the renderer; only B submits draws per tick. One tick per RAF is intentional: this measures controlled workload cadence and callback wall time, not the interactive fixed-clock/HUD path. Every warm-up and measured tick is counted, every replay independently verified against the measured world's final snapshot, all untraced replay bytes must match. GL errors after setup or after the final submission reject the trial outside the timing window. Trace uses a separate bounded rendering trial and verifies its exact command prefix including the required cancellation every 113 ticks. No timing threshold gates CI.

Raw RAF intervals and callback durations are retained with nearest-rank p50/p95/p99, min/max/mean, observed RAF Hz and counts above 16.667/33.333 ms budgets. RAF interval includes browser scheduling; callback duration is not GPU time or CPU consumption. The first interval follows a priming callback; final rendering submission is not proof of presentation. No fixed monitor refresh or 60 FPS result is assumed.

GC collection uses Chromium CDP tracing (devtools.timeline, v8, blink.user_timing) in a separate trial. Only complete MajorGC/MinorGC events on the renderer thread intersecting the two user timing markers are counted; both markers must have positive integer process and thread IDs. Union of clipped spans avoids double counting overlaps. Zero observed events is not absence of GC; concurrent/background, differently named and non-complete events are excluded. Trace is capped at 240 measured frames, with a 32 MiB retrieval cap; incomplete/full-buffer traces fail instead of sealing a misleading result. Raw trace is retained. No explicit GC request.

## Local execution

From a clean checkout, use existing Playwright or a development-only uv environment:

```sh
uv run --no-project --with playwright==1.56.0 python -m playwright install chromium
uv run --no-project --with playwright==1.56.0 python scripts/browser_perf.py --renderer swiftshader --out /tmp/fpsjs-perf-sw
uv run --no-project --with playwright==1.56.0 python scripts/browser_perf.py --renderer native --out /tmp/fpsjs-perf-native
(cd /tmp/fpsjs-perf-native && sha256sum -c SHA256SUMS)
```

Native launches headed without forcing SwiftShader; it rejects known software (including Intel OpenSWR/SWR) and unidentified renderers, records unmasked WebGL vendor/renderer and CDP GPU metadata. A hardware-looking string is not physical attestation. SwiftShader requires observed SwiftShader. Compare matching browser versions, viewport/DPR, workloads, host conditions and refresh rates; do not pool renderer classes. For longer owner characterization use `--frames 1170 --warmup 30 --pairs 8 --trace-frames 120` (up to 18 trials, including the one trace; no assertion of endurance beyond this bounded workload). Output must be a fresh directory outside checkout.

The receipt includes the exact candidate SHA, baseline reference, packaged-file hashes, browser and host metadata, raw samples, replay parity, trace observations and checksums for report, replay and trace. Failed experiments may leave an unsealed output directory; do not treat it as accepted evidence. The reference SHA establishes vendor continuity; A/B is rendering on/off at the candidate, not a release-to-release comparison.

CI runs a small software-renderer experiment (60 measured frames, 20 warm-up, two alternating pairs, 60 traced frames) in addition to all existing tests, allocation profiler and real interactive smoke. The harness also runs two isolated browser negative controls after all measurements: attachment-less framebuffer submissions and a valid but unrelated zero-tick replay must both be rejected. Native GPU and extended trials are owner-run; no measurements are claimed before evidence exists.
