#!/usr/bin/env python3
"""Copy an explicit static-runtime allowlist into a fresh directory."""
import shutil
import sys
from pathlib import Path
from verify_vendor import verify

ROOT = Path(__file__).resolve().parents[1]
FILES = ("index.html", "site.css", ".nojekyll", "LICENSE", "NOTICE")
DIRS = ("demos/proving-ground", "modules/proving-ground", "vendor/vanillajs")


def package(destination):
    verify()
    destination = Path(destination).resolve()
    if ROOT == destination or ROOT in destination.parents or destination.exists():
        raise ValueError("destination must be new and outside the checkout")
    destination.mkdir(parents=True)
    for name in FILES:
        shutil.copyfile(ROOT / name, destination / name)
    for name in DIRS:
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(ROOT / name, target)
    verify(destination / "vendor" / "vanillajs")
    print(f"Packaged {destination}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: package_site.py NEW_DESTINATION")
    package(sys.argv[1])
