# MATERIAL-001 · v0.2.0 candidate

The Proving Ground opens with procedural materials. Choose **Flat colour** or **Procedural materials** in the pause menu, or press **V** during play. Both profiles use the same camera, four retained position/colour meshes, face topology, actor visibility and fog. The flat profile uses the pinned VANILLAJS renderer. The material profile adds per-face UVs in metres and eight original 32 × 32 tiles for the deck, bulkheads, braced crates, treads, targets, enamel, signal strips and paint. Nearest sampling at wrapped texel centres keeps each tile inside its atlas cell. Textures and UVs upload once per context.

## Compare at the same commit

```sh
uv run --no-project --with playwright==1.56.0 python scripts/browser_perf.py --compare-profiles --renderer swiftshader --frames 60 --warmup 20 --pairs 2 --trace-frames 60 --out /tmp/fpsjs-material
(cd /tmp/fpsjs-material && sha256sum -c SHA256SUMS)
```

The existing observatory records its rendering-on/off trials and separate flat-renderer GC trace. The additional drawn comparison alternates flat/material then material/flat on the same 960 × 540 canvas and deterministic fixture. Each trial must reproduce the reference replay byte for byte and pass WebGL error checks. Full-frame RGBA hashes must repeat within each profile and differ across the pair. The PNGs show the final pose. Readback, hashing and encoding run after timing.

Read `profileComparisons` in `report.json` for each pair's raw samples, distributions and signed B minus A deltas. Callback timings include simulation and CPU submission. RAF measures delivery cadence. The experiment does not measure GPU completion or shader startup time. Use `--renderer native` for a separate headed run on the owner's GPU.
