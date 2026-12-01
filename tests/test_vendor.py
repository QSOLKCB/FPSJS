import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from verify_vendor import ROOT, verify


class VendorTest(unittest.TestCase):
    def test_exact_and_tamper(self):
        self.assertEqual(verify(), 14)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "vendor"
            shutil.copytree(ROOT, root)
            file = root / "modules/math/index.js"
            file.write_bytes(file.read_bytes() + b"\n")
            with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
                verify(root)


if __name__ == "__main__":
    unittest.main()
