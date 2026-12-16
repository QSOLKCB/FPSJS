#!/usr/bin/env python3
"""Copy an explicit static-runtime allowlist into a fresh directory."""
import shutil
import sys
import json
from pathlib import Path
from verify_vendor import verify

ROOT = Path(__file__).resolve().parents[1]
FILES = ("MODULES.json", "modules/fx/impacts.js", "modules/fx/composite.js", "modules/proving-ground/sound.js",
         "modules/acoustic/footsteps.js", "modules/acoustic/mixer.js", "modules/intelligence/relay.js",
         "index.html", "site.css", "assets/fpsjs-banner.svg", "LICENSE", "NOTICE",
         "demos/proving-ground/index.html", "demos/proving-ground/app.js",
         "modules/proving-ground/index.js", "modules/proving-ground/render.js",
         "modules/proving-ground/courses.js", "modules/proving-ground/environment.js",
         "modules/proving-ground/actors.js", "modules/proving-ground/mesh.js", "modules/proving-ground/viewmodel.js",
         "modules/proving-ground/scene.js", "modules/materials/index.js", "modules/materials/pass.js",
         "modules/materials/program.js", "modules/lighting/index.js", "modules/lighting/resources.js",
         "modules/lighting/range-lightmap.js", "modules/lighting/basin-lightmap.js",
         "modules/proving-ground/clock.js", "modules/proving-ground/replay-log.js",
         "station.css", "demos/radiance/index.html", "demos/radiance/app.js",
         "modules/radiance/splats.js", "modules/radiance/pass.js", "modules/radiance/orbit.js", "modules/radiance/sample.js",
         "modules/hybrid/scene.js", "modules/hybrid/world.js", "modules/hybrid/floor.js", "modules/hybrid/view.js",
         "modules/hybrid/station.js", "modules/hybrid/local-files.js",
         "foundry/index.html", "foundry/app.js", "foundry/document.js", "foundry/plan.js",
         "modules/interop/boomer.js", "modules/interop/after-zero.js", "modules/sdk/index.js", "modules/sdk/mission.js", "modules/sdk/survey.js",
         "demos/revolution/index.html", "demos/revolution/app.js", "docs/SDK.md")


def package(destination, root=ROOT):
    root = Path(root).resolve()
    vendor = root / "vendor" / "vanillajs"
    verify(vendor)
    manifest = json.loads((vendor / "manifest.json").read_text(encoding="utf-8"))
    paths = (*FILES, "vendor/vanillajs/manifest.json",
             *("vendor/vanillajs/" + row["path"] for row in manifest["files"]))
    destination = Path(destination).resolve()
    if root == destination or root in destination.parents or destination.exists():
        raise ValueError("destination must be new and outside the checkout")
    for name in paths:
        source = root / name
        if not source.is_file() or source.is_symlink() or any(
                parent.is_symlink() for parent in source.parents if parent != root):
            raise ValueError(f"invalid runtime path: {name}")
    destination.mkdir(parents=True)
    for name in paths:
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / name, target)
    verify(destination / "vendor" / "vanillajs")
    print(f"Packaged {destination}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: package_site.py NEW_DESTINATION")
    package(sys.argv[1])
