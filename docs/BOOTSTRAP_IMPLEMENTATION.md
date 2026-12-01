# FPS-BOOTSTRAP-001 candidate

Proving Ground is an original static industrial target range. It composes pinned public Character, Combat3D, WeaponFeel, FixedClock, Renderer and BoxVertexStream modules. Targets are stationary and do not fire back. The weapon overlay is a cosmetic CSS silhouette; detailed animated 3D viewmodels, materials, audio, AI, Gaussian splats and multiplayer are not delivered. Look is admitted once per fixed tick; no claim of display-frame-independent look or measured input latency.

## Run

From the checkout: `python3 -m http.server 8000 --bind 127.0.0.1`, then visit the local root. No npm install or external runtime requests. GitHub Pages root deployment is compatible; the existing Pages settings are not changed.

## Verification

```sh
node --test tests/*.test.js
python -m unittest discover -s tests -p 'test_*.py'
python scripts/package_site.py /tmp/fpsjs-site
uv run --with playwright==1.56.0 python -m playwright install chromium
uv run --with playwright==1.56.0 python scripts/browser_smoke.py --site /tmp/fpsjs-site --out /tmp/fpsjs-evidence
```

CI explicitly uses Ubuntu 24.04 with Playwright 1.56.0. Ubuntu 26.04 on the floating ubuntu-latest runner failed browser dependency installation in run 46600876706, after all seven Node tests, the Python test and packaging passed. Keep the browser installation and smoke tests mandatory; review runner and Playwright upgrades together.

The offline verifier checks exact upstream Git blobs and SHA-256, closure and tamper rejection. The browser suite runs packaged local HTTP, fallback aiming, a real target hit, replay export/verification, restart, a pointer-lock request and blocked remote requests. A denied headless pointer lock is not proof of native capture compatibility. Browser report records renderer identity; no hardware FPS assertion.

## Allocation discipline

Static scene and target meshes are uploaded once, retained across play and restart, and disposed on page removal/context loss. One bounded typed-array stream builds geometry. The frame diagnostic uses a fixed 240-sample ring, with sorting only during the throttled p95 read. The game reuses input/movement/pose records, updates HUD on simulation ticks rather than every frame, and avoids combat snapshots in render loops. It still allocates on ticks, validates commands, copies upstream snapshots, and records bounded replay commands. The upstream renderer still allocates camera matrices. No zero-allocation or reduced-GC claim. Dedicated FPS-GC-001 and FPS-PERF-001 follow this bootstrap. Do not weaken validation to reduce allocation.

## Evidence status

This is a candidate. CI is configured but outcomes must be checked at the exact PR head. Native GPU performance, pointer-lock feel, owner playthrough and context-restoration endurance remain acceptance work. No release or Pages deployment is asserted.

## Review corrections

Replay comparison ignores object member order but preserves arrays and exact field values. Browser capture requires renderer readiness; replay imports use latest-selection ownership. FPSJS's GroundClock adapter handles near-whole discarded debt after the catch-up cap without editing the pinned clock. Checkout attributes preserve exact vendor bytes even with core.autocrlf=true; the static packager copies explicit runtime paths only. Browser verification exercises held-input cancellation, asynchronous replay ordering, unavailable WebGL and actual non-persisted page removal with GPU resource counters. No vendor code changes.

FPS-GC-001 supersedes the bootstrap's per-tick replay arrays and diagnostic slice allocations; see [Allocation Discipline](FPS_GC_001.md). The v1 replay wire format remains unchanged.
