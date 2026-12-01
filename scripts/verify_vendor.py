#!/usr/bin/env python3
"""Offline exact-byte and public-module closure verification."""
import hashlib
import json
import re
from pathlib import Path, PurePosixPath

PIN = "9d95d74b355ec17add32db0b55f0f71130f9c004"
ROOT = Path(__file__).resolve().parents[1] / "vendor" / "vanillajs"
EXPECTED = {"character", "collision", "combat3d", "input", "math", "navigation",
            "projectiles", "render-packing", "render-webgl", "time", "weapon-feel", "weapons"}


def verify(root=ROOT):
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    if manifest["commit"] != PIN or manifest["release"] != "v3.5.0":
        raise ValueError("wrong upstream pin")
    modules = manifest["modules"]
    if set(modules) != EXPECTED or set(manifest["roots"]) != EXPECTED:
        raise ValueError("wrong module closure")
    expected_paths = {"LICENSE", "NOTICE"}
    for name, meta in modules.items():
        path = f"modules/{name}/index.js"
        if meta["entry"] != path or not set(meta["depends"]) <= EXPECTED:
            raise ValueError(f"invalid module declaration: {name}")
        expected_paths.add(path)
        source = (root / path).read_text(encoding="utf-8")
        imports = set(re.findall(r"from\s+['\"]\.\./([^/'\"]+)/index\.js['\"]", source))
        if imports != set(meta["depends"]):
            raise ValueError(f"dependency mismatch: {name}: {imports}")
    rows = manifest["files"]
    if len(rows) != len(expected_paths) or {r["path"] for r in rows} != expected_paths:
        raise ValueError("wrong file allowlist")
    actual_paths = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
    if actual_paths != expected_paths | {"manifest.json"}:
        raise ValueError("unexpected vendored paths")
    for row in rows:
        p = root / PurePosixPath(row["path"])
        if p.is_symlink():
            raise ValueError(f"symlink: {p}")
        data = p.read_bytes()
        if hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError(f"SHA-256 mismatch: {row['path']}")
        blob = b"blob " + str(len(data)).encode("ascii") + b"\0" + data
        if hashlib.sha1(blob, usedforsecurity=False).hexdigest() != row["upstreamBlob"]:
            raise ValueError(f"upstream Git blob mismatch: {row['path']}")
    return len(rows)


if __name__ == "__main__":
    print(f"Verified {verify()} pinned VANILLAJS files")
