import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from browser_perf import trace_trial


class TraceSession:
    def __init__(self, data_loss=False):
        self.handlers = {}
        self.data_loss = data_loss
        self.closed = False
        self.detached = False

    def on(self, event, handler):
        # Playwright's sync API attaches metadata to registered handlers.
        setattr(handler, "_pw_impl_instance_", handler)
        self.handlers[event] = handler

    def send(self, method, params=None):
        if method == "Tracing.end":
            self.handlers["Tracing.tracingComplete"](
                {"stream": "trace", "dataLossOccurred": self.data_loss}
            )
        elif method == "IO.read":
            events = [
                {"name": name, "cat": "blink.user_timing", "ph": "I",
                 "ts": ts, "pid": 1, "tid": 2}
                for name, ts in (("fpsjs.perf.begin", 1000), ("fpsjs.perf.end", 2000))
            ]
            return {"data": json.dumps({"traceEvents": events}), "eof": True}
        elif method == "IO.close":
            self.closed = True

    def detach(self):
        self.detached = True

    def new_browser_cdp_session(self):
        return self


class BrowserPerfTest(unittest.TestCase):
    def test_trace_callback_and_stream(self):
        session = TraceSession()
        with tempfile.TemporaryDirectory() as out:
            result, summary = trace_trial(
                session, object(), lambda page, mode, trace: {"mode": mode, "trace": trace},
                Path(out),
            )
            self.assertEqual(result, {"mode": "render", "trace": True})
            self.assertEqual(summary["windowMs"], 1)
            self.assertEqual(len(json.loads((Path(out) / "trace.json").read_text())["traceEvents"]), 2)
        self.assertTrue(session.closed)
        self.assertTrue(session.detached)

    def test_trace_data_loss_is_rejected(self):
        with tempfile.TemporaryDirectory() as out:
            with self.assertRaisesRegex(ValueError, "trace incomplete or buffer full"):
                trace_trial(TraceSession(data_loss=True), object(), lambda *args, **kwargs: {}, Path(out))
