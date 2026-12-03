# LIGHT-001 · v0.3.0 candidate

The Proving Ground opens with baked lighting. Use the pause-menu selector or **V** during play to change the rendering of the current world. All five profiles share the same geometry, camera, target visibility, simulation and replay.

| Profile | Illumination | Shadow casters |
| --- | --- | --- |
| Flat colour | Vertex tint and fog | — |
| Procedural materials | Textured vertex tint and fog | — |
| Baked lightmaps | Per-face direct irradiance on the nine architectural solids, with cool ambient fill | Static architecture |
| Directional light | Outward face normals, warm directional key and cool ambient fill | — |
| Directional light + shadows | Directional light with four depth comparisons per fragment | Architecture, range geometry and surviving targets |

Signal strips carry their own colour. Uncharted trim and targets use the directional term in the baked profile. The 256 × 256 single-channel lightmap contains 54 face charts with isolated filtering borders. The offline bake samples four sub-texel rays per texel against the original static boxes. Runtime decodes the shipped map once per context on first use. Regenerate with `node scripts/bake-range-lightmap.mjs` and verify with `node scripts/bake-range-lightmap.mjs --check`.

The live shadow profile renders one extra orthographic pass into a 512 × 512 RGBA8 texture with a 16-bit depth renderbuffer. It needs standard WebGL 1 only. Shadow casters use the same live-mesh visibility test as the camera. The fixed light volume encloses the bounded range. The resolution and depth bias limit fine contact detail. Map textures, programs and attribute buffers are retained across frames and released on context loss or disposal. An unavailable shadow framebuffer leaves the current profile playable.

## Measure the cost

```sh
uv run --no-project --with playwright==1.56.0 python scripts/browser_perf.py --compare-profiles --renderer swiftshader --frames 60 --warmup 20 --pairs 2 --trace-frames 60 --out /tmp/fpsjs-lights
(cd /tmp/fpsjs-lights && sha256sum -c SHA256SUMS)
```

The report pairs flat/material, material/baked, material/directional and directional/shadow. AB and BA trials use identical replay bytes. Each pair includes raw RAF intervals, callback work and signed B minus A deltas. A separate fixed-pose experiment warms one draw, then times eight draws with a one-pixel readback and a completion wait. Its wall time includes submission, rasterization, readback and synchronization. It runs outside the RAF samples and GC trace. The timings exclude resource creation and bake generation.

The visual probe counts actual camera and shadow draw submissions, fingerprints the framebuffer and saves each profile's final view. The interactive smoke additionally removes a target and requires pixels outside its visible silhouette to brighten. The evidence includes renderer identity, viewport, environment, exact commit and checksums. Use a fresh output directory and `--renderer native` to collect a separate headed hardware result.
