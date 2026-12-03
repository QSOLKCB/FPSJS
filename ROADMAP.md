# FPSJS development roadmap

The v0.1–v0.9 work is integrated on main. The v1.0.0 review candidate implements the five remaining milestones. Its playable reference, native viewer, local authoring workflow and supported host contracts are documented in the [SDK guide](docs/SDK.md). Owner acceptance and release tagging follow review.

| Candidate | Mission | Acceptance direction |
| --- | --- | --- |
| v0.1.0 | FPS-BOOTSTRAP-001 — Proving Ground | Pinned core, playable original arena, replay and static package |
| v0.1.1 | FPS-GC-001 — Allocation Discipline | Profile and reduce evidenced hot-loop allocation, with replay parity |
| v0.1.2 | FPS-PERF-001 — Performance Observatory | Bounded GC traces, frame distributions and repeatable A/B evidence |
| v0.2.0 | MATERIAL-001 | UVs, procedural textures, surface library and A/B comparison |
| v0.3.0 | LIGHT-001 | Lighting, shadows, baked lightmaps and measured cost |
| v0.4.0 | VIEWMODEL-001 | Original articulated hands, weapons and event-driven animation |
| v0.5.0 | ACTOR-001 | Mesh actors, animation and hit-region correspondence |
| v0.6.0 | WORLD-001 | Terrain, complex environments, retained geometry and LOD |
| v0.7.0 | FX-001 | Decals, pooled particles, fog, bloom and compositing |
| v0.8.0 | ACOUSTIC-001 | Spatial audio, material footsteps, bounded reverb |
| v0.9.0 | INTELLIGENCE-001 | Real-time fictional NPC decisions, navigation and bounded encounter policy |
| v0.10.0 | RADIANCE-001 | Experimental native Gaussian splat viewer |
| v0.11.0 | HYBRID-001 | Mesh/splat compositing and shared collision/navigation coordinates |
| v0.12.0 | FOUNDRY-001 | Local visual level, material and asset editors |
| v0.13.0 | INTEROP-001 | Opt-in adapters for Boomer-Shooter and AFTER//ZERO |
| v1.0.0 | THE FIRST-PERSON REVOLUTION | Reviewed SDK and reference game |

The experimental radiance path has a bounded original sample, an 8,192-kernel cap and a shared-depth browser check. The Proving Ground renderer continues to run independently. Native GPU cost and captured-scene quality remain open measurements.

The moving Relay Drill builds on the articulated world and lighting candidates. [FX, audio and encounter controls](docs/RANGE_SYSTEMS.md)

## Verification budgets

Targets, not measurements: core checks under 30 seconds; browser smoke 1–2 minutes; routine PR verification under five minutes. Measure before claiming these budgets are met. Extended endurance, native GPU profiling and owner playthrough are separate release/scheduled gates. Never disable a necessary correctness check simply to meet a time target.
