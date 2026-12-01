# FPSJS — agent instructions

## Authority and boundaries

- Work in FPSJS only. Do not modify VANILLAJS, its workflows, existing games, Pages settings or branch protection unless separately authorised by the owner.
- Use reviewable feature branches and PRs. Do not merge, tag, publish releases or enable auto-merge without owner approval.
- Pin upstream release and full commit SHA; verify per-file hashes and complete transitive public-module closure. No unreviewed upstream main or demo code as API.
- Maintain one canonical gameplay state. Renderers, animation, audio, wall time and GPU readbacks cannot determine gameplay. Input admission and simulation timing must be explicit.
- Preserve accepted replay semantics; document ruleset changes and supported runtime scope. Do not claim cross-runtime float identity without evidence.
- Use native ES modules and standard browser APIs. Prefer Python standard library, uv run and uvx when suitable. Node built-in tests are permitted for development only; no mandatory npm dependencies, build pipeline, Docker or cloud services.
- Do not introduce donor code or assets until exact revision, per-file rights, licence compatibility, notices and asset provenance are reviewed. Reference-only design research is distinct from reuse.
- Treat level/asset files as untrusted inert data. Bound lengths, counts, dimensions, allocation and decompression; reject invalid input transactionally. No executable pack content or remote URLs.
- Report exact tested SHA, commands, environment, expected/actual results and executed versus inferred checks. Never fabricate receipts, performance numbers or screenshots.
- Keep PR checks small and relevant; retain safety/correctness checks. Long endurance and native-GPU release checks are separate, not silently discarded.
- Use original fictional assets and names. Avoid copying trademarked game content.
