# FPS-GC-001 — The Allocation Discipline

Candidate v0.1.1; baseline FPSJS v0.1.0 at `db28c4b743f41b9192abacf1fb519034a7d233352c0b1173e4f10bf895d82d04`. No vendor changes.

## Scope and allocation inventory

The released app retained a fresh 10-element JS command array every tick (up to 36,000), copied timer records twice per tick, recreated input helpers and formatted unchanged HUD text. Its p95 read copied a new Float64 buffer. These are directly observable source-level allocation sites; the relative runtime cost is measured separately.

| Change | Contract |
| --- | --- |
| ReplayLog | Lazy 256-tick chunks, 2 Float64 look deltas + 8 Int8 controls per tick; one cancellation flag per boundary. No retained command arrays. |
| WeaponFeel adapter | Private reusable timer and input records; public timer() still returns an owned copy. |
| HUD | Cache DOM nodes and primitive fields; construct text or change CSS only on relevant changes. |
| FrameSamples | Retained sort scratch, unchanged nearest-rank p95 and ring contents. |

ReplayLog owns a fresh ProvingGround; callers must advance/cancel through it. Strict command validation still occurs in ProvingGround. No external replay data bypasses existing admission. Export materialises ordinary JSON arrays, preserves the v1 wire format, duplicate cancellation semantics and same-runtime replay verification. Max typed payload is 36,001 cancellation bytes plus 141 × 6,144 chunk bytes = 902,305 bytes (excluding JS object overhead). At startup the cancellation array is allocated; chunks grow lazily. This is a capacity tradeoff, not a claim that short sessions use less memory.

## Verify

```sh
node --test tests/*.test.js
python -m unittest discover -s tests -p 'test_*.py'
node scripts/profile_gc.mjs /tmp/fpsjs-gc-evidence
(cd /tmp/fpsjs-gc-evidence && sha256sum -c SHA256SUMS)
```

The profiler requires the exact baseline commit in local Git history; CI fetches history and verifies the unchanged vendor tree before loading baseline code into a fresh temporary directory. It compares 1,200 actual simulation ticks, every snapshot, the complete JSON replay bytes, p95 outputs and candidate verification of the baseline replay. It records alternating CPU timing trials and separate Node V8 heap sampling, reporting sampled live bytes and top callsites, exact tested checkout, runtime and sealed JSON. A correctness mismatch fails CI. Timing and sample counts are observational, not pass/fail thresholds. CI continues to require the existing real Chromium smoke, including replay, lifecycle and cleanup.

## Boundaries

No forced GC, no changes to combat, collision or upstream validation, no claim of zero allocations. The retained Combat3D snapshots, strict command validation and upstream camera/math calls still allocate. Node sampling is not a browser GC trace, total allocation measurement or native GPU benchmark. FPS-PERF-001 will characterize frame distributions and actual observed GC activity on browser workloads. Do not promote a timing or GC benefit without inspecting evidence. Native GPU acceptance and long endurance remain separate.

**Correctness outranks speed.**
