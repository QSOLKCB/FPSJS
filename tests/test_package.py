import shutil
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from package_site import FILES, ROOT, package
from verify_vendor import verify


class PackageTest(unittest.TestCase):
    def test_allowlist_excludes_backups(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "checkout"
            for name in FILES:
                target = root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / name, target)
            shutil.copytree(ROOT / "vendor", root / "vendor")
            for name in ("demos/proving-ground/app.js~", "modules/proving-ground/private.txt"):
                (root / name).write_text("must not ship", encoding="utf-8")
            out = Path(tmp) / "site"
            package(out, root)
            expected = set(FILES) | {
                p.relative_to(root).as_posix() for p in (root / "vendor").rglob("*") if p.is_file()
            }
            self.assertEqual({p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file()}, expected)
            modules = json.loads((out / "MODULES.json").read_text())["modules"]
            self.assertTrue(all((out / module["entry"]).is_file() for module in modules.values()))

    def test_vendor_checkout_with_autocrlf(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            shutil.copyfile(ROOT / ".gitattributes", root / ".gitattributes")
            shutil.copytree(ROOT / "vendor", root / "vendor")
            def git(*args):
                subprocess.run(["git", "-c", "core.autocrlf=true", *args], cwd=root,
                               check=True, capture_output=True)
            git("init", "-q")
            git("add", ".gitattributes", "vendor")
            shutil.rmtree(root / "vendor")
            git("checkout-index", "-a", "-f")
            self.assertEqual(verify(root / "vendor" / "vanillajs"), 14)
