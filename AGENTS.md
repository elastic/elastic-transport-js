# AGENTS.md

## Setup commands

Always use `npm` commands, not `yarn`, `pnpm` or any other third-party packaging tool.

- Install dependencies: `npm install`
- Run all tests: `npm test`
- Run just unit tests: `npm run test:unit`
- Run just the linter: `npm run lint`
- Fix linter issues: `npm run lint:fix`
- Build TypeScript (outputs both ESM and CommonJS): `npm run build`
- Run property-based tests (Hegel; known bugs are marked `todo`): `npm run test:property`. Must pass when changing `src/`.

## Testing

**The entire test suite (`npm test`) must pass and exit cleanly before you commit code.**

Never defer a fix for anything that can cause unbounded memory or CPU use (infinite recursion, exponential traversal, etc.), even if the bug predates your change.

## Project Structure

- **src/** - TypeScript source files
- **lib/** - Compiled CommonJS output
- **esm/** - Compiled ES Module output
- **test/unit/** - Unit tests
- **test/acceptance/** - Integration/acceptance tests
- **test/property/** - Hegel property-based tests (not part of `npm test`; run on PRs and weekly in CI)

## Development Workflow

1. Make changes to `src/**/*.ts` files
2. Run `npm test` (which will also rebuild all code changes first) to verify all tests pass
3. Single test: `npm run build && npx tap test/unit/<file>.test.ts` (tests import built `lib/` via root `index.js`).

Build notes:

- `prebuild` runs lint, so lint errors block tests. Lint covers `src/` only.
- `lib/`, `esm/`, `src/version.generated.ts` are generated; never hand-edit.
- New public exports: update `src/index.ts`, root `index.d.ts`, `test/unit/commonjs-import.test.ts` and `test/unit/esm-import.test.mjs`.
- ESM relative imports need `.js` extensions. Load `undici` lazily.
- Every file needs the Apache SPDX license header (`npm run license-header`).
- Keep devDependency versions pinned exactly.
- Supported: Node >= 20 (CI: 20/22/24/25 on Linux/macOS/Windows) and Bun (`npm run test:unit-bun`). Don't use APIs missing from Node 20.

## Compatibility

- `@elastic/elasticsearch` (8.x and 9.x) reads the symbols in `src/symbols.ts` and the `Transport` fields keyed by them. Never rename or remove them, or any export.
- Behavior can differ between the 8.x and 9.x branches; fixes get backported, so verify per branch.
- Put new cross-cutting request behavior in `src/middleware/`, not in `Transport.request`.
- Per-request options must behave and validate like the constructor options. Test both paths.
- The request path and pool `getConnection` are hot paths (benchmarked on PRs). Avoid extra allocations, awaits and deep merges.

## Request and error invariants

- Stream bodies are never retried (`maxRetries` forced to 0). Keep `content-length` correct after any body transform.
- A timed-out node is marked dead even when `retryOnTimeout` is false.
- Never leak credentials into errors, logs, diagnostics or OTel spans. Error `meta` goes through redaction.
- All errors extend `ElasticsearchClientError`. Messages are non-empty strings; preserve `cause`. An already-aborted signal rejects with `RequestAbortedError`.
- Undici: decode bodies from the concatenated buffer (per-chunk decode corrupts multi-byte chars). Destroy response bodies on error/abort. Keep `reset: false`.
- Enforce `maxResponseSize`/`maxCompressedResponseSize` on streamed bytes, not only on `content-length`.
- Inputs to fuzz-check mentally: `__proto__` keys, `%` in URL credentials, cyclic objects in redaction, URL path prefixes.

## Connection pools

- `getConnection` must return a live connection while any exist; the dead list must stay consistent with the connections.
- `Connection.close()` closes its agent/pool, which a function `agent` option may share across connections. Only close connections the pool owns exclusively; leave unused discarded instances to GC.
- Pool changes need property tests. A fix for a known bug flips its `todo` property test to enabled.

## OS Compatibility

All code in `src/` and `test/`, and any scripts run by `npm` that are defined in package.json, must be runnable with equivalent results on Linux, MacOS and Windows. For example, running the following scripts using `npm run`:

```bash
# BAD - Creates invalid JSON on Windows with single quotes
echo '{"type":"module"}' > file.json

# GOOD - Use Node.js for cross-platform JSON file creation
node -e "require('fs').writeFileSync('file.json', JSON.stringify({type:'module'}, null, 2))"
```

## Adding new agent instructions

All markdown instructions authored for other agents must be as concise as possible.

If a specific action you learned to do better will be useful to other agents doing the same task in the future, but may not be needed for ALL agent-related tasks, create or update skills in `.github/skills/`.

If you learned something that will be useful to any contributor to this project, update `AGENTS.md`.
