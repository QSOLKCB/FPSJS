# Articulated models, actors and terrain

Open the Proving Ground or Relay Basin from the home page. Both run from the static package over local HTTP. In Relay Basin, the broad quarry terraces lead under the viaduct. Follow the eastern stair from the north shelf to reach the upper span. Each course has three relay automatons.

| Milestone | In the range | Data driving the presentation |
| --- | --- | --- |
| v0.4.0 · VIEWMODEL-001 | Forge Press and Tuning Fork models, paired work gloves with wrist, knuckle and thumb joints, moving slide and removable power cell | Confirmed WeaponFeel recoil, flash and ADS, the selected timer's reload progress, character velocity and simulation tick |
| v0.5.0 · ACTOR-001 | Brass-bodied automatons with scanning optics, articulated shoulders and a brief pulse on the struck plate. **Show hit regions** outlines the head in cyan and the body in amber. | The actor ID, position and height from Combat3D feed its public region function. Confirmed damage identifies the struck part. At zero health the actor leaves the draw list. |
| v0.6.0 · WORLD-001 | Relay Basin adds six traversable terraces, an underpass, a viaduct and an eleven-step access stair. Both courses have a faceted ridge perimeter and relay masts. | Character movement, shot occlusion and the drawn structures use the same metre-space solid definitions. The ridges and masts sit outside the playable perimeter. |

The two weapon models share the Forge firing and ammunition rules. A depth-cleared camera-space pass keeps both hands visible up against a wall. Repeated draws at a fixed tick hold the pose. A shot rejected by combat produces no new discharge. The targets are stationary training automatons.

## Retained geometry and detail

All five visual profiles work on both courses. The original nine solids retain their baked map. Relay Basin's 33 solids have a separate 256 × 256 bake containing 198 face charts. Articulated actors receive material and directional lighting in the selected profile and cast shadows from their current pose. The hands, scenery and ridge ring use their authored vertex colours. The pause menu and **V** switch profiles during the same session.

The course structures and the atlas of limbs, mechanical parts, ridges and scenery upload when the renderer opens. The renderer selects draw ranges and transforms for each frame. Restart reuses the buffers. Restoring a lost WebGL context rebuilds the active profile and course before the player resumes.

The twelve ridge patches have matching edge vertices in both meshes. Each patch has 128 triangles at fine detail and 32 at coarse detail. Automatic mode enters fine detail inside 14 m of a patch's inner-edge midpoint and leaves it at 18 m. In the pause menu, forcing **Fine** or **Coarse** gives 1,536 or 384 ridge triangles across the course. These counts cover the ridge ring only.

## Replay and verification

The original range keeps the four-field `fpsjs.proving-ground.v1` wire format. Relay Basin uses `fpsjs.relay-basin.v2` with a 7.5 m drawn and collidable perimeter above the viaduct and roof. Earlier `fpsjs.relay-basin.v1` recordings retain their original wall heights during verification. Each format serves to bind its spawn, solids and actor layout. Either page can verify either local recording. The visual profile, weapon appearance, region overlay and terrain detail are presentation choices outside the tape.

`tests/scene.test.js` checks posed mesh vertices against the upstream head/body bounds, real hits, shared terrain seams, LOD hysteresis and a recorded walk across both elevations of the viaduct. The packaged browser smoke compares real WebGL pixels after changing each visual control at one frozen tick, checks buffer uploads over play and restart, exercises context restoration and verifies a Basin export from the original course. The allocation audit still checks the original range against the v0.1.0 baseline over 1,200 ticks.

All meshes, glove and automaton parts, quarry structures and ridge tessellations are original FPSJS procedural geometry. The existing VANILLAJS pin supplies the public simulation, geometry and renderer primitives. The browser evidence records the renderer and software versions for each run.
