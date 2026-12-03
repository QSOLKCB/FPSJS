# Proving Ground range systems

From the checkout, run `uv run --no-project python -m http.server 8000 --bind 127.0.0.1` and open the local foundry. **Enter Proving Ground** opens the stationary range. **Enter Relay Drill** opens a fresh session with three moving drones. In either range, choose a presentation profile and input mode. Escape pauses the simulation and silences the room.

## FX-001 · v0.7.0

Confirmed impacts emit six sparks. Decal triangles receive a two-unit depth bias in the bloom and direct passes. A hit on a static solid also leaves a dark mark clipped to the struck face. Marks on walls, floors and ledges share scene depth with the original meshes. Hits on moving targets emit sparks. Thirty-two decal slots and 96 spark slots reuse storage in insertion order. A decal lasts up to 600 accepted ticks and the longest spark lasts 26 ticks. The display frame reads the pools after fixed-clock catch-up.

The FX profile adds denser distance fog and renders into a WebGL 1 RGBA8 texture with a 16-bit depth attachment. Its longest edge is capped at 1,280 pixels and the device limits. A fullscreen pass adds a nine-sample bright halo to the scene. An unavailable composite target falls back to direct rendering with depth-tested impacts and fog. Switching off **Impact FX, fog & bloom** selects the classic range profile. Context restoration recreates the GPU resources, and play resumes on user input.

## ACOUSTIC-001 · v0.8.0

Enable **Spatial sound** and choose Play. Confirmed shots sound at their origin, impacts sound at the contact point, and a completed relay chirps at the pad. The listener follows the player's admitted eye position and orientation. Feet accumulate grounded travel. The central steel strip, stone floor and timber step and cover use distinct synthesised cues. Walking a player against a wall or moving through the air does not accumulate footfalls.

At most 12 one-shot voices play at once. Each uses equal-power panning and inverse distance attenuation. A shared mono send excites a finite room impulse lasting at most 280 ms or 32,768 samples, whichever is shorter. All sound is synthesised locally. Pausing disconnects active voices and discards the room tail. A denied or unavailable audio context leaves the range playable.

## INTELLIGENCE-001 · v0.9.0

The relay drill uses three training drones on authored patrols. A player within six metres or a confirmed shot can send one drone to the gold pad. A successful delivery increments the relay counter and emits one local presentation event. The encounter admits one responder at a time. An assignment expires after 480 ticks and completion, expiry or the responder's elimination starts a 120-tick admission cooldown.

A fixed round robin gives one drone a decision every six ticks. That decision can run one four-neighbour A* search with at most 96 expanded cells on the pinned VANILLAJS NavigationGrid. The 17 × 32 grid uses the arena's X/Z coordinates. Occupancy includes the drone's width, walls, ledges, cover and overhead obstructions. Drones finish a cardinal segment before changing route. A blocked or over-budget search yields no partial route. Drone-to-drone collision is outside this drill's rules.

The simulation passes drone poses to Combat3D before resolving the player's command. Rendered targets and hit regions use the resulting actor positions. Eliminated drones stop moving. The stationary range exports `fpsjs.proving-ground.v1` and the relay drill exports `fpsjs.relay-drill.v1`. Import selects the ruleset from the header and verifies the full result, including the relay policy and pending routes. Presentation switches and audio permissions are local preferences.

## Verification

```sh
node --test tests/*.test.js
uv run --no-project python -m unittest discover -s tests -p 'test_*.py'
uv run --no-project python scripts/package_site.py /tmp/fpsjs-range-site
uv run --no-project --with playwright==1.56.0 python -m playwright install chromium
uv run --no-project --with playwright==1.56.0 python scripts/browser_smoke.py --site /tmp/fpsjs-range-site --out /tmp/fpsjs-range-evidence
```

Use fresh output directories. The browser report records sampled bloom pixels, offline stereo energy and reverb decay, a moving-drill replay, context restoration, optional-feature fallbacks and resource cleanup. The Performance Observatory measures the five rendering profiles independently of the optional FX pass. Native GPU performance and speaker or headphone listening require a separate hardware run.
