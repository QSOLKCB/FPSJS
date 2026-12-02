"""Pure, dependency-free reductions for FPS-PERF-001."""
import math
import re
import json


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
    if (re.search(r"\b(?:swr|openswr)\b", name) or
            any(x in name for x in ("swiftshader", "llvmpipe", "softpipe", "software", "swrast", "basic render", "lavapipe"))):
        return "software"
    if any(x in name for x in ("nvidia", "geforce", "radeon", "amd", "intel", "apple", "adreno", "mali")):
        return "hardware-reported"
    return "unknown"


def gc_summary(events):
    """Only complete MajorGC/MinorGC devtools.timeline events on marked thread.
    Counts are observed events, not a complete GC census. Clip durations to
    marker window and union overlapping spans rather than summing twice."""
    def valid_id(value):
        return type(value) is int and value > 0

    def marker(name):
        matches = [e for e in events if e.get("name") == name
                   and "blink.user_timing" in e.get("cat", "").split(",")
                   and e.get("ph") in ("I", "i", "R")]
        if len(matches) != 1:
            raise ValueError("missing or ambiguous trace marker: " + name)
        e = matches[0]
        if not valid_id(e.get("pid")) or not valid_id(e.get("tid")):
            raise ValueError("invalid trace window: missing or invalid process/thread ID")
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
                not valid_id(e.get("pid")) or not valid_id(e.get("tid")) or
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


def workload_events(replay, ticks):
    """Admit exactly one command per tick, with cancellation every 113 ticks."""
    if type(ticks) is not int or not 0 <= ticks <= 1200:
        raise ValueError("invalid workload tick count")
    events = json.loads(replay)["events"]
    if not isinstance(events, list) or len(events) != ticks + ticks // 113:
        raise ValueError("workload event count mismatch")
    cursor = 0
    for tick in range(1, ticks + 1):
        if not isinstance(events[cursor], list):
            raise ValueError("workload command missing")
        cursor += 1
        if tick % 113 == 0:
            if events[cursor] is not None:
                raise ValueError("workload cancellation missing")
            cursor += 1
    return events


def require_trace_prefix(reference, traced, reference_ticks, trace_ticks):
    if trace_ticks > reference_ticks:
        raise ValueError("trace workload exceeds reference")
    expected = workload_events(reference, reference_ticks)
    actual = workload_events(traced, trace_ticks)
    length = trace_ticks + trace_ticks // 113
    if actual != expected[:length]:
        raise ValueError("trace workload prefix mismatch")
