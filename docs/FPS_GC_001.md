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

ReplayLog owns a fresh ProvingGround; callers must advance/cancel through it. Strict command admission captures validated own data-descriptor values into owned scratch storage; the recorder and world consume the same capture. A reserved Int8 code preserves negative zero in in-memory exports. The world independently validates the recorder capture; this adds validation work but does not retain per-tick arrays. No external replay data bypasses existing admission. One own-key enumeration validates the exact reported key set before descriptors are read, including phantom proxy keys; length and field values are captured from their own data descriptors without ordinary caller property reads. If an authoritative step or cancellation throws after admission, the recorder permanently faults: further stepping, cancellation and export are refused, and the demo requires restart. Invalid commands rejected before mutation do not fault the recording. Player timers are resolved by actor identity, including when additional actors sort before the player. Export materialises ordinary JSON arrays, preserves the v1 wire format, duplicate cancellation semantics and same-runtime replay verification. Max typed payload is 36,001 cancellation bytes plus 141 × 6,144 chunk bytes = 902,305 bytes (excluding JS object overhead). At startup the cancellation array is allocated; chunks grow lazily. This is a capacity tradeoff, not a claim that short sessions use less memory.

## Verify

```sh
node --test tests/*.test.js
python -m unittest discover -s tests -p 'test_*.py'
node scripts/profile_gc.mjs /tmp/fpsjs-gc-evidence
(cd /tmp/fpsjs-gc-evidence && sha256sum -c SHA256SUMS)
```

The profiler requires the exact baseline commit in local Git history; CI fetches history, checks out the exact PR head (or push SHA), asserts that SHA, and verifies the unchanged vendor tree before loading baseline code into a fresh temporary directory. The profiler rejects dirty checkouts and ignored files in measured source paths before loading any repository module dependency (including the profiling helper) and before sealing; put the evidence directory outside the checkout. The profiler removes its own temporary baseline before the final clean check, including when TMPDIR points inside the checkout. Allocation URLs are normalized using encoded, directory-bounded file URL prefixes, baseline first, so spaces and other encoded characters do not misattribute baseline sites. It compares 1,200 actual simulation ticks, every post-step and post-cancellation snapshot, the complete JSON replay bytes, each p95 output and candidate verification of the baseline replay. It records alternating elapsed wall-time and process CPU usage trials and separate Node V8 heap sampling, reporting sampled live bytes and top displayed locations (aggregate by function, URL and line across caller stacks before ranking), exact tested checkout, runtime and sealed JSON. Storage counts/bytes are recorder-reported structural statistics, not independent heap-retention measurements; no observed candidate retained-array count is claimed. The receipt format is fpsjs.gc.001.v2. A correctness mismatch fails CI. Timing and sample counts are observational, not pass/fail thresholds. CI continues to require the existing real Chromium smoke, including replay, lifecycle and cleanup.

## Boundaries

No explicit forced GC in uninstrumented timing trials; V8 heap sampling may trigger GC. No changes to combat, collision or upstream validation, no claim of zero allocations. The retained Combat3D snapshots, strict command validation and upstream camera/math calls still allocate. Node sampling is not a browser GC trace, total allocation measurement or native GPU benchmark. FPS-PERF-001 will characterize frame distributions and actual observed GC activity on browser workloads. Do not promote a timing or GC benefit without inspecting evidence. Native GPU acceptance and long endurance remain separate.

**Correctness outranks speed.**
