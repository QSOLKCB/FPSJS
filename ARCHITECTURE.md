# FPSJS architecture — founding proposal

Status: v0.3.0 implementation candidate. The reference range has selectable flat, textured, baked, directional and shadowed WebGL profiles.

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

The reference range implements textured meshes, baked lightmaps, directional lighting and shadows. Animated actors and the cinematic and radiance profiles are roadmap work. Separate content style from quality and backend selection. Start with a native baseline; profile each increment. Context loss, unsupported capabilities, resource disposal and fallback are explicit contracts.

## Hybrid scene

Visual splats, physical collision proxies and navigation data share a validated coordinate system and transform. Animated actors, doors and interactive props remain mesh entities. Splats are not collision, AI visibility or gameplay authority. Mutual occlusion, depth compositing, memory limits, sorting artifacts and dynamic-light limitations must be evaluated before hybrid promotion. A future offline authoring pipeline may import captured assets only with consent and documented rights.

## Layout (proposed)

- modules/: renderer, materials, textures, lighting, mesh, animation, viewmodel, environment, particles, decals, spatial-audio, intelligence, navigation3d, gaussian-splat, asset-loader, level-format.
- vendor/vanillajs/: minimal pinned public modules, manifest and notices.
- demos/: Proving Ground and independent labs.
- foundry/: later authoring tools.
- tests/, scripts/, evidence/, docs/: verification and provenance.

Directories are introduced when implemented, not as empty claims.
