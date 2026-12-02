"""Pure, dependency-free reductions for FPS-PERF-001."""
import math


def distribution(samples):
    if not samples or any(type(x) not in (int, float) or not math.isfinite(x) or x < 0 for x in samples):
        raise ValueError("invalid samples")
    ordered = sorted(samples)
    def rank(p):
        return ordered[math.ceil(p * len(ordered)) - 1]
    return {"count": len(ordered), "minMs": ordered[0], "p50Ms": rank(.50),
            "p95Ms": rank(.95), "p99Ms": rank(.99), "maxMs": ordered[-1],
            "meanMs": math.fsum(ordered) / len(ordered)}


def frame_distribution(samples):
    result = distribution(samples)
    if any(x <= 0 for x in samples):
        raise ValueError("nonpositive RAF interval")
    result.update({"observedRafHz": 1000 * len(samples) / math.fsum(samples),
                   "over60HzBudget": sum(x > 1000 / 60 for x in samples),
                   "overTwo60HzBudgets": sum(x > 2000 / 60 for x in samples)})
    return result


def renderer_class(gpu):
    name = gpu.get("unmaskedRenderer")
    if not isinstance(name, str) or not name.strip():
        return "unknown"
    name = name.lower()
    if any(x in name for x in ("swiftshader", "llvmpipe", "softpipe", "software", "swrast", "basic render", "lavapipe")):
        return "software"
    if any(x in name for x in ("nvidia", "geforce", "radeon", "amd", "intel", "apple", "adreno", "mali")):
        return "hardware-reported"
    return "unknown"


def gc_summary(events):
    """Only complete MajorGC/MinorGC devtools.timeline events on marked thread.
    Counts are observed events, not a complete GC census. Clip durations to
    marker window and union overlapping spans rather than summing twice."""
    def marker(name):
        matches = [e for e in events if e.get("name") == name
                   and "blink.user_timing" in e.get("cat", "").split(",")
                   and e.get("ph") in ("I", "i", "R")]
        if len(matches) != 1:
            raise ValueError("missing or ambiguous trace marker: " + name)
        e = matches[0]
        if not isinstance(e.get("ts"), (int, float)) or not math.isfinite(e["ts"]):
            raise ValueError("invalid marker timestamp")
        return e
    begin, end = marker("fpsjs.perf.begin"), marker("fpsjs.perf.end")
    thread = (begin["pid"], begin["tid"])
    lo, hi = begin["ts"], end["ts"]
    if (end["pid"], end["tid"]) != thread or hi <= lo:
        raise ValueError("invalid trace window")
    counts = {"MajorGC": 0, "MinorGC": 0}
    spans = []
    for e in events:
        name = e.get("name")
        if (name not in counts or e.get("ph") != "X" or
                "devtools.timeline" not in e.get("cat", "").split(",") or
                (e.get("pid"), e.get("tid")) != thread):
            continue
        start, duration = e.get("ts"), e.get("dur")
        if (not isinstance(start, (int, float)) or not isinstance(duration, (int, float))
                or not math.isfinite(start) or not math.isfinite(duration) or duration < 0):
            raise ValueError("invalid GC event")
        stop = start + duration
        if start >= hi or stop <= lo:
            continue
        counts[name] += 1
        spans.append((max(lo, start), min(hi, stop)))
    merged = []
    for a, b in sorted(spans):
        if merged and a <= merged[-1][1]:
            merged[-1][1] = max(b, merged[-1][1])
        else:
            merged.append([a, b])
    return {"windowMs": (hi-lo)/1000, "pid": thread[0], "tid": thread[1],
            "observedCompleteEvents": counts,
            "observedUnionMs": math.fsum(b-a for a, b in merged)/1000,
            "scope": "complete MinorGC/MajorGC devtools.timeline events intersecting marked renderer thread window; zero is not proof of no GC"}
