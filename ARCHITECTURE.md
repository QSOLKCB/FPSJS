# FPSJS architecture

The v1.0.0 candidate adds an offline scene SDK and Signal Station alongside the Proving Ground range. [Public API and technical review](docs/SDK.md)

## Dependency direction

Game-owned rules, assets and UI → FPSJS adapters and specialised modules → source-pinned VANILLAJS public modules → native browser APIs. VANILLAJS never imports FPSJS. Existing games may continue independently.

The bootstrap dependency is VANILLAJS v3.5.0, commit `9d95d74b355ec17add32db0b55f0f71130f9c004`, resolved from the release ref. The manifest at that commit contains the twelve-module closure listed in the bootstrap mission. Import only that closure plus legally required notices; record paths and SHA-256 hashes. Future additions require explicit manifest review.

## Ownership

| Layer | Owns | Must not own |
| --- | --- | --- |
| Game | Rules, missions, win conditions, authored content | GPU-specific outcomes |
| Simulation | Character, collisions, timers, combat, tick commands | DOM, GPU, audio-device state |
| Presentation | Camera interpolation, materials, viewmodels, visual FX, audio | Health, hit resolution, authoritative positions |
| Asset admission | Bounded validation and immutable accepted data | Executable scripts or network side effects |
| Tooling | Editors, local packaging, receipts | Silent mutation of accepted releases |

Use a right-handed +Y-up, -Z-forward convention in metres; document coordinate transforms at every adapter boundary. Choose a 60 Hz bootstrap composition to match WeaponFeel's documented step rate; do not silently feed 120 Hz character-lab timing into that API. Render frames can interpolate accepted state and respond to look independently with explicit once-only input consumption.

A replay binds ruleset, initial state, seed, tick commands and version identities. Same-runtime replay parity is the initial target. Changes in presentation quality must not change authoritative commands or state hashes.

The relay drill advances its encounter on each accepted Proving Ground tick. It sends the resulting drone poses to Combat3D before hit resolution. Rendering reads the committed actor snapshot. Impact effects and Web Audio consume the events of each accepted tick, including ticks between display frames. The drill selects a separate replay format at construction. [Range systems](docs/RANGE_SYSTEMS.md)

## Rendering capabilities

- CLASSIC: textured geometry and baked lights/lightmaps.
- ENHANCED: lit meshes, shadows, animated actors, material detail.
- CINEMATIC: optional HDR/PBR, post-processing, richer lighting.
- RADIANCE: experimental Gaussian splats plus ordinary meshes.

The reference range implements textured meshes, baked lightmaps, directional lighting and shadows. The range also has animated actors, impact effects, fog and bloom. Signal Station and the standalone viewer exercise the experimental radiance pass. Separate content style from quality and backend selection. Start with a native baseline; profile each increment. Context loss, unsupported capabilities, resource disposal and fallback are explicit contracts.

## Hybrid scene

Visual splats, physical collision proxies and navigation data share a validated coordinate system and transform. Animated actors, doors and interactive props remain mesh entities. Splats are not collision, AI visibility or gameplay authority. Mutual occlusion, depth compositing, memory limits, sorting artifacts and dynamic-light limitations must be evaluated before hybrid promotion. A future offline authoring pipeline may import captured assets only with consent and documented rights.

## Implemented layout

- `modules/hybrid/` admits versioned local scenes, compiles quarter-turn transforms and owns the shared floor queries and hybrid view.
- `modules/radiance/` reads and writes bounded clouds and projects visible ellipsoids. The pass owns its blend and depth-write state during the transparent draw.
- `modules/sdk/` exposes the v1 entry, Signal Station rules and same-runtime replay verification.
- `modules/interop/` contains two explicitly imported host data adapters.
- `foundry/` edits detached scene revisions and previews the same compiled scene used by the game.
- `demos/` holds the range, Gaussian viewer and Signal Station. The vendor manifest pins the shared runtime. The static packager admits runtime files explicitly.
