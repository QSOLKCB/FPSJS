# FPSJS v1 SDK · The First-Person Revolution

Signal Station is the reference game for the v1 scene SDK. Its three coils, gantries and housing are original procedural assets. The game and Foundry import the same compiler, collision queries and WebGL renderer. The older range, basin and moving drill retain their own rules and replay formats. The SDK version is `1.0.0`.

## Run locally

From a checkout, create the distributable runtime and serve it from loopback.

```sh
uv run --no-project python scripts/package_site.py ../fpsjs-site
uv run --no-project python -m http.server --bind 127.0.0.1 --directory ../fpsjs-site 8000
```

Open `http://127.0.0.1:8000/`. The package contains all modules, the pinned vendor closure, examples, editors, licences and this guide. Both public adapters load only when selected. The shipped game uses keyboard and optional pointer-lock mouse input.

## Use the public entry

Place this module beside the package’s root page, with a visible, sized `<canvas id="view"></canvas>`. The example draws the mission’s initial state and takes one accepted simulation tick.

```js
import {
  signalStation, SignalMission, HybridView, orientation, verifyRun
} from './modules/sdk/index.js';

const scene = signalStation();
const mission = new SignalMission(scene);
const view = new HybridView(document.querySelector('#view'), scene);
function draw() {
  const {position: [x, z], yaw, pitch, mask} = mission.state;
  view.setRelays(mask);
  view.draw([x, 1.59, z], orientation(yaw, pitch), 'hybrid');
}
draw();
mission.step([0, 1, 0, 0, 0]);
draw();
const verified = verifyRun(mission.save());
view.dispose();
```

| Export | Contract |
| --- | --- |
| `SDK_VERSION`, `SCENE_FORMAT`, `LIMITS` | SDK version, public scene identity and admission limits. |
| `admitScene(data)`, `readScene(text)` | Validate and detach a plain object or bounded UTF-8 JSON text. Return a deeply frozen scene. |
| `compileScene(scene)` | Return the admitted scene, transformed boxes, transformed splats and planar floor queries. Identical admitted objects reuse their compiled world. |
| `world.floor.clear(a,b)`, `.route(a,b)`, `.move(position,delta)` | XZ world metres. Query a swept standing footprint, find a route through clear edges, or move by up to one metre from a valid position with wall sliding. A route includes its input endpoints, or is empty if disconnected. |
| `HybridView(canvas,scene)` | Own a WebGL 1 renderer. `setScene(scene)` replaces scene data, `setRelays(bitmask)` sets marker colours, and `draw(position,quaternion,mode,{markers})` draws one frame. Modes are `mesh`, `splat`, `hybrid`. Call `dispose()` on teardown and reconstruct after context restoration. |
| `gaussian(center,scale,rotation,rgba)`, `readSplat(buffer)`, `writeSplat(cloud)` | Construct a normalized record or convert a bounded local binary cloud. `SPLAT_LIMIT` and `SPLAT_BYTES` describe the wire budget. |
| `OrbitCamera`, `orientation(yaw,pitch)` | Orbit framing and camera-to-world XYZW orientation in radians. Camera construction works without a DOM. Calling `attach(canvas,redraw)` replaces any previous binding and returns a cleanup function. Call `detach()` on teardown. |
| `signalStation()`, `SignalMission(scene)`, `GroundClock` | Original reference scene, deterministic mission and bounded 60 Hz clock. The mission exposes `state`, `world`, `ticks`, `phase`, `step(command)` and `save()`. |
| `verifyRun(text)`, `RUN_FORMAT`, `RUN_BYTES`, `MAX_TICKS` | Re-simulate the embedded scene and commands, reject a mismatched result, return the verified terminal or in-progress state. |

The SDK entry can be imported in a CPU-only ES module environment. Construct the view only after acquiring a canvas. The other range, lighting, actor, audio and encounter modules have their existing entries in `MODULES.json`.

## Layout survey

`surveyScene(scene)` returns a detached report with `connected`, total `distance` and ordered `legs` through spawn, numbered relays and exit. Each leg includes `from`, `to`, the same walking `path` used by SignalMission admission, path length in metres (null if disconnected), and `blocker`. This is the first instance intersected by the direct segment at 1.59 m eye height, or null for clear. Closed faces count and source order breaks ties. The report measures this route without claiming optimality. Sight ignores facing, splats and markers. Low walls can block walking while leaving a clear view. The editor shows both results and gameplay stays unchanged.

This original layout diagnostic takes design inspiration from qengine's separation of level data and game logic (klaussilveira/qengine at 4bbbb604e5ce578541c8ed8c9f1f428d4fbf6c32). No donor code, formats or assets were imported.

## Gaussian wire format and compositing

The experimental viewer accepts local uncompressed `.splat` files of 1–8,192 consecutive 32-byte records. Each record has six little-endian float32 values at offsets 0–23 (XYZ centre in metres, then three positive principal-axis standard deviations), four straight RGBA bytes at 24–27, and four unsigned quaternion bytes in **WXYZ** order at 28–31. Decode a quaternion component as `(byte-128)/128`, then normalize. The JS representation uses **XYZW**. Export quantizes colour and rotation. PLY, trained spherical-harmonic coefficients and compressed capture formats are outside this reader.

The pass rotates the three covariance axes into camera space, projects with the perspective Jacobian and evaluates an elliptical Gaussian truncated at three standard deviations. It sorts visible centres back-to-front with source order as the tie breaker. Opaque mesh depth is written first. Splats depth-test at centre depth and blend premultiplied RGBA without depth writes. Large intersecting kernels and near-plane crossings can show centre-order or clipping artifacts. Colour is view independent.

At capacity the input is 256 KiB and the retained interleaved GPU vertex buffer is 1,769,472 bytes. A changed pose updates the projected vertices. Holding projection, canvas dimensions and camera pose stable reuses the upload. The packaged browser check records synchronized draw/readback observations for changed, held and turned poses, visible counts and actual GPU buffer size. It does not establish a native-GPU frame-rate target.

## Scene format and coordinates

`fpsjs.scene.v1` stores inert JSON. Required fields are `format`, `name`, `grid`, `spawn`, `yaw`, `relays`, `exit`, `materials`, `assets` and `instances`. Export a file from Foundry for a complete worked example. This minimal level is playable.

```json
{
  "format":"fpsjs.scene.v1", "name":"First relay",
  "grid":{"origin":[-4,-4],"size":[8,8],"cell":1},
  "spawn":[0,2], "yaw":0, "relays":[[0,0]], "exit":[0,-2],
  "materials":[{"id":"steel","rgb":[0.3,0.4,0.45]}],
  "assets":[{"id":"plinth","boxes":[{"center":[0,0.5,0],"size":[1,1,1],"material":"steel"}],"splats":[]}],
  "instances":[{"id":"east","asset":"plinth","at":[2,0,0],"turn":1,"scale":1}]
}
```

World axes are +Y up and −Z forward. Box dimensions are full XYZ lengths. Each asset contains local boxes with a palette reference and local Gaussians with their own RGBA. An instance uniformly scales, rotates about +Y in quarter turns, then translates. The compiler uses that transform for visible box vertices, AABBs, Gaussian centres and covariance axes. Floor navigation samples the same transformed boxes across a standing body 0.6 m wide and 1.8 m tall. Splats and objective markers are visual. The reference walking plane is Y=0. Elevated walkable surfaces, jumping and volumetric navigation belong to other rulesets.

The grid origin is its lower XZ corner. Cell centres are half a cell inside the boundary. `spawn`, relay points and extraction are world XZ, and yaw is in radians. Queries check continuous clearance between cell centres, with start and goal connectors and a straight-line shortcut. The editor can retain a disconnected draft. Starting a mission requires a route to every landmark.

The scene text limit is 4 MiB. Limits include 64 materials, 64 assets, 256 placements, 16 relays, a 64 × 64 grid and ±512 m world bounds. Both source totals and expanded totals are limited to 1,600 boxes and 8,192 splats. Invalid references, transforms, fields and nonfinite numbers reject the revision before it becomes the playable world.

## Local authoring

1. Open **Foundry** and start with Signal Station, select **New level**, or load a local JSON document. The floor plan and orbit preview share the current scene.
2. Choose an asset. Place, move or remove instances on the plan or enter XYZ, quarter turns and uniform scale in the inspector. Set the start, relays and extraction with the map tool. **Apply level** also commits the grid, name and starting heading.
3. Edit a material’s RGB or ID. Shared references update across placements. In **Reusable assets**, edit a numbered box or Gaussian, add or remove parts, import a local cloud as a prototype, or export the prototype’s local kernels. Each placed copy uses the edited prototype.
4. **Undo** restores a previous accepted revision. History retains up to twelve revisions and 8 MiB of serialized snapshots. **Export scene** creates a persistent, portable JSON file. **Play this level** hands the accepted revision to the reference game through same-tab session storage. The Foundry link returns to that level.

## Opt-in host adapters

The adapters produce detached FPSJS scene data. The host retains simulation, inputs, AI and replay ownership. No host package or editor extension is installed.

| Host input | Mapping and scope |
| --- | --- |
| Boomer-Shooter `readArena(text)`, or a JSON projection with `pack.settings.{title,size}`, `pack.spawns.player`, `pack.solids[].{center,size,color,material}` | Import the exact compiled boxes including floor, walls, platforms and expanded stair treads. Metres and axis directions already match. Preserve flat RGB and material distinctions. The planar adapter accepts ground-level player starts. Imported deathmatch geometry initially has no relays and its exit marker is at the start. Set mission objectives in Foundry before designing a Signal Station course. |
| AFTER//ZERO v1 sector JSON | Tile centres are `[3*x,3*z]`, grid origin is `[-1.5,-1.5]`. Reverse the host yaw sign. Merge adjacent equal tiles in each row. Low cover is 1.35 m, walls and physical glass are 4.5 m, coolant is a traversable floor marking. Use original FPSJS finishes. Preserve spawn, terminals and extraction. Host combat, hazard damage, progression and transparent glass shading are host-owned. |

```js
import {fromBoomerArena} from './modules/interop/boomer.js';
import {fromAfterSector} from './modules/interop/after-zero.js';
// arena is the host's readArena result; sector is its exported v1 map.
const arenaScene = fromBoomerArena(arena);
const sectorScene = fromAfterSector(sector);
```

In Foundry, select the source format before **Open JSON**. For Boomer-Shooter, export a small projection from a host-owned tool using `JSON.stringify({pack:{settings:arena.pack.settings,spawns:arena.pack.spawns,solids:arena.pack.solids}})`. Its editable source content goes through the host’s own `readArena` compiler first.

The optional read-only compatibility check pins **Boomer-Shooter** `a47610d01e36d999af5a7af6b0ed4cdfead66015` (`src/sim/arena.js`, `content/foundry.json`) and **AFTER-ZERO** `406a45927b819f7383f71649d261de675552ca9c` (`public/src/maps.js`, `public/src/game.js`). Supply clean local checkouts. It compares native source geometry and walkability against the adapted result for the shipped Boomer arena and all eight AFTER//ZERO sectors.

```sh
node scripts/check_host_adapters.mjs ../Boomer-Shooter ../AFTER-ZERO
```

## Reference game and replay

WASD moves, arrow keys turn or move, I/K adjust pitch and **E** operates a relay or extraction within 1.55 m across a clear footprint. Restore the relays in any order and operate the exit. Escape pauses, and **Restart** creates a new run. A five-minute tick budget ends unfinished runs.

A command is `[strafe,forward,yawUnits,pitchUnits,use]`. Movement inputs are integers in −1…1, look inputs are integers in −127…127 at 0.004 rad/unit and use is 0 or 1. Each call advances 1/60 s. The save contains the versioned ruleset, admitted scene, tick commands and expected simulation state. Verification reconstructs the mission using those inputs. It checks reproducibility in the same runtime. Run exports are user-editable, with no authenticity or cross-runtime float guarantee.

## Technical review and release evidence

| Boundary reviewed | Executable evidence |
| --- | --- |
| Binary admission and scene limits | `tests/sdk.test.js` checks an independently encoded cloud, quaternion order, malformed records, getters, dangling references, frozen copies and expanded quotas. |
| Coordinates, rendering and movement | Node checks a rotated, scaled asset, thin walls, overhead clearance and complete route segments. `tests/browser/hybrid.js` reads actual pixels for near/far occlusion, camera-order reversal and rotated anisotropy. |
| Authoring boundary | A rejected edit preserves its predecessor. Packaged browser interaction edits a material, places an asset, imports/exports a cloud and scene, undoes an edit and plays the exact local level. |
| Rules and replay | Node completes the shipped three-relay course through normal inputs, verifies extraction, rejects tampering and exercises timeout. Chromium completes an edited level and the shipped three-relay reference game through keyboard input, verifies the extraction recording and checks identical replay bytes across context restoration. |
| Packaging and compatibility | The allowlist and pinned vendor hashes are checked. Browser smoke blocks outbound requests. Both host adapters have synthetic CI fixtures and a separately reproducible pinned-host check. Existing range replays and profiling checks run in the same verification workflow. |

```sh
node scripts/bake-range-lightmap.mjs --check
node --test tests/*.test.js
uv run --no-project python -m unittest discover -s tests -p 'test_*.py'
uv run --no-project python scripts/package_site.py ../fpsjs-site
uv run --no-project --with playwright==1.56.0 python scripts/browser_smoke.py --site ../fpsjs-site --out ../fpsjs-evidence
```

The browser evidence artifact contains the SDK results under `report.json → sdk`, screenshots of the viewer, editor and game, plus exported scene, cloud and run files. WebGL 1 / Chromium SwiftShader is the automated rendering environment. Independent maintainer review, native-GPU characterization and the owner’s release decision remain open.
