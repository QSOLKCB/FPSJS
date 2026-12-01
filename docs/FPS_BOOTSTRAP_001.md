# FPS-BOOTSTRAP-001 — Proving Ground

Status: implementation candidate; see [actual scope and verification](BOOTSTRAP_IMPLEMENTATION.md).

## Baseline

VANILLAJS v3.5.0 at `9d95d74b355ec17add32db0b55f0f71130f9c004` ([commit](https://github.com/QSOLKCB/VANILLAJS/commit/9d95d74b355ec17add32db0b55f0f71130f9c004)). The public MODULES.json at this ref was inspected for the following complete dependency closure:

```
character collision combat3d input math navigation
projectiles render-webgl time weapon-feel weapons render-packing
```

Fetch the exact files from this commit and verify imports against the declared closure. Preserve upstream licence/notice obligations. Record each relative path, hash and any authorised derivative separately. The candidate vendors these twelve modules, including the allocation-conscious render-packing addition, and upstream notices.

## Scope

Build an original industrial training arena with mouse look, WASD, jump, crouch, pause/resume, finite ammunition and targets. Use real character/Combat3D/WeaponFeel contracts and a coherent 60 Hz tick. A target hit must come from combat events, not animation. Render one retained native WebGL baseline, and define a read-only presentation seam for future render profiles. No claim of advanced lighting, skeletal animation, multiplayer or splats in this release.

A minimal home page links to the playable demo and docs. Serve as a static tree from localhost or the owner's existing GitHub Pages configuration. Do not assume Pages deployment mode; inspect it or ask the owner before changing workflows. No mandatory remote runtime requests.

## Acceptance

- Validate pinned closure and per-file SHA-256 integrity; test tampered-file rejection.
- Run deterministic command-tape tests twice in the same runtime; compare canonical snapshots. Exercise movement, collision, shooting, reload, pause and input cancellation.
- Browser smoke: real pointer-lock lifecycle or documented explicit fallback, no unintended launch shot, no stale input, actual target hit, restart and resource cleanup.
- Repeated render-only changes must not alter authoritative state. No visual feature claims without actual rendered output.
- Test packaged relative URLs and offline local HTTP use. No mandatory CDN, no npm install.
- Record exact head, commands, results, browser/GPU identity and limitations. Separate hosted software-rendering timing from native GPU/owner acceptance.
- PR only, owner review before merge/tag.

Potential development commands, to be implemented and verified: Node built-in test runner, Python standard-library packaging, uv run with pinned browser verification dependencies. Do not describe these as working until the corresponding files exist.
