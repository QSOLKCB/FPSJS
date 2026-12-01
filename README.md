# FPSJS — The First-Person Foundry

**Native JavaScript. Advanced rendering. Deterministic gameplay.**

> VANILLAJS provides the laws of the world. FPSJS brings that world to life.

FPSJS is a planned 3D PureJS companion engine for first-person games, from textured retro shooters in the stylistic traditions of Doom, Duke Nukem, Quarantine and Rise of the Triad to modern mesh-based and experimental photorealistic environments. These are style influences only, not affiliated products or imported assets.

**QSOL-IMC — THIS IS NOT A PRODUCT. THIS IS INDEPENDENCE.**

[Architecture](ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [Agent instructions](AGENTS.md) · [Reference register](docs/REFERENCES.md) · [Bootstrap mission](docs/FPS_BOOTSTRAP_001.md) · [GitHub Pages](https://qsolkcb.github.io/FPSJS/)

## Status

FPS-BOOTSTRAP-001 implementation candidate: [Proving Ground](demos/proving-ground/) is an original playable target range with fixed 60 Hz combat, local replay verification and retained WebGL geometry. See [implementation and limitations](docs/BOOTSTRAP_IMPLEMENTATION.md). No release, deployed build or measured performance is claimed until verification and owner acceptance.

FPSJS is independently developed and released. [VANILLAJS](https://github.com/QSOLKCB/VANILLAJS) remains unchanged. The first pinned dependency is its v3.5.0 release, commit `9d95d74b355ec17add32db0b55f0f71130f9c004`. No floating main, CDN imports or compulsory framework.

## What we intend to build

- Classic textured low-poly, enhanced lit mesh, cinematic and experimental radiance rendering capabilities.
- Detailed viewmodels, articulated actors, environmental audio and reusable FPS intelligence.
- Validated offline level, material and asset authoring.
- A shared Proving Ground with interchangeable visual profiles over the same authoritative world.
- Opt-in migration adapters for existing games; games keep their own identity and rules.

Native ES modules, WebGL and Web Audio are the default. WebGPU and third-party renderer adapters are optional research, not prerequisites. No npm installation, bundler, account, Docker or cloud service required for the proposed static runtime. Development verification may use Node's built-in test runner and pinned browser tooling.

## Licence

Apache-2.0. Preserve the existing LICENSE. Third-party source and assets require separate licence, provenance and attribution checks before import. See [NOTICE](NOTICE).
