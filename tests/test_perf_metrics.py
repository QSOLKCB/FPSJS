import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from perf_metrics import distribution, frame_distribution, renderer_class, gc_summary, require_trace_prefix
import json


def marker(name, ts, pid=1, tid=2):
    return {"name": name, "cat": "blink.user_timing", "ph": "I", "ts": ts, "pid": pid, "tid": tid}


def gc(name, ts, dur, pid=1, tid=2):
    return {"name": name, "cat": "devtools.timeline", "ph": "X", "ts": ts,
            "dur": dur, "pid": pid, "tid": tid}


class PerfMetricsTest(unittest.TestCase):
    def test_quantiles_and_budget(self):
        r = frame_distribution([10, 20, 30, 40])
        self.assertEqual((r["p50Ms"], r["p95Ms"], r["p99Ms"]), (20, 40, 40))
        self.assertEqual(r["observedRafHz"], 40)
        self.assertEqual((r["over60HzBudget"], r["overTwo60HzBudgets"]), (3, 1))
        for bad in ([], [float("nan")], [-1], [True], [0]):
            with self.assertRaises(ValueError):
                frame_distribution(bad)
        self.assertEqual(distribution([0])["meanMs"], 0)

    def test_renderer_classification(self):
        for value, expected in (("ANGLE (NVIDIA, SwiftShader)", "software"),
                                ("ANGLE (NVIDIA RTX 5060 Ti)", "hardware-reported"),
                                ("llvmpipe", "software"),
                                ("ANGLE (Intel Corporation, SWR (LLVM 12.0.0, 256 bits), OpenGL 3.3)", "software"),
                                ("Intel OpenSWR", "software"), (None, "unknown"),
                                ("WebKit WebGL", "unknown")):
            self.assertEqual(renderer_class({"unmaskedRenderer": value}), expected)

    def test_gc_scope_overlap_and_clipping(self):
        events = [marker("fpsjs.perf.begin", 1000), marker("fpsjs.perf.end", 5000),
                  gc("MinorGC", 500, 1000), gc("MajorGC", 1200, 1000),
                  gc("MinorGC", 4500, 2000), gc("MinorGC", 2000, 3000, tid=3),
                  gc("MajorGC", 5000, 1000), gc("V8.GCScavenger", 1000, 4000)]
        r = gc_summary(events)
        self.assertEqual(r["observedCompleteEvents"], {"MajorGC": 1, "MinorGC": 2})
        self.assertEqual(r["observedUnionMs"], 1.7)
        self.assertEqual(r["windowMs"], 4)
        for bad in (events[1:], events + [events[0]], [events[0], marker("fpsjs.perf.end", 5000, tid=9)]):
            with self.assertRaises(ValueError):
                gc_summary(bad)
        self.assertEqual(gc_summary(events[:2])["observedUnionMs"], 0)

    def test_invalid_marker_thread_ids(self):
        for value in (None, 0, -1, True, 7.0, "7"):
            for field in ("pid", "tid"):
                for which in (0, 1):
                    events = [marker("fpsjs.perf.begin", 1000), marker("fpsjs.perf.end", 2000)]
                    events[which][field] = value
                    with self.assertRaisesRegex(ValueError, "invalid trace window"):
                        gc_summary(events)
        for field in ("pid", "tid"):
            events = [marker("fpsjs.perf.begin", 1000), marker("fpsjs.perf.end", 2000)]
            del events[0][field]
            with self.assertRaisesRegex(ValueError, "invalid trace window"):
                gc_summary(events)
        events = [marker("fpsjs.perf.begin", 1000), marker("fpsjs.perf.end", 2000),
                  gc("MinorGC", 1200, 500, tid=True), gc("MinorGC", 1200, 500, tid=None)]
        self.assertEqual(gc_summary(events)["observedUnionMs"], 0)

    def test_trace_prefix_requires_boundary_cancellation(self):
        command = [0] * 10
        def tape(events):
            return json.dumps({"events": events})
        reference = tape([command] * 113 + [None] + [command] * 7)
        require_trace_prefix(reference, tape([command] * 112), 120, 112)
        require_trace_prefix(reference, tape([command] * 113 + [None]), 120, 113)
        with self.assertRaisesRegex(ValueError, "event count"):
            require_trace_prefix(reference, tape([command] * 113), 120, 113)
        with self.assertRaisesRegex(ValueError, "cancellation missing"):
            require_trace_prefix(reference, tape([command] * 114), 120, 113)
        with self.assertRaisesRegex(ValueError, "prefix mismatch"):
            require_trace_prefix(reference, tape([[1] + [0] * 9] + [command] * 112 + [None]), 120, 113)
