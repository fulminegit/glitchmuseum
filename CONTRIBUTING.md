# Contributing to GlitchMuseum

1. Choose a recurring failure with observable evidence. Check the [collection](exhibits/) for the same pattern.
2. Copy the [custom exhibit layout](examples/custom-exhibit/) into `exhibits/GM-<id>/`. Ask the maintainer to assign an available ID in the proposal. Keep the ID stable after merge.
3. Label the case as synthetic, documented incident, or contributed trace. For a real trace, obtain publication permission and record the source and license before sending a pull request.
4. Write the task, failure explanation, and mitigation. Include paired fixture files with the same initial state. Mark the event where the failure becomes observable.
5. Declare checks that fail for the intended reason and pass against the corrected fixture. Add a regression test for new behavior.
6. Build the core, refresh the fingerprints with `node scripts/validate.mjs --stamp`, and run `npm run check`. Review the diff before opening a PR.
7. Maintainers review evidence, licensing, sanitization, check quality, and reproducibility.

Remove credentials, personal information, internal paths, and customer data before sharing evidence. The automatic scan flags some patterns and cannot establish that a trace is safe to publish.

First contributions can strengthen an assertion against missing evidence, improve keyboard navigation, or add an example showing how an evaluation tool can emit an observed fixture. Propose the intended behavior and its evidence first.

Choose an [unassigned good first issue](https://github.com/fulminegit/glitchmuseum/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+no%3Aassignee) for a concrete task with acceptance criteria. The [help wanted queue](https://github.com/fulminegit/glitchmuseum/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22+no%3Aassignee) includes cross-tool examples and compatibility work. Check the issue for a linked pull request before starting.

## Quickstart for contributors

```sh
npm ci --ignore-scripts
npm run build
npm run cli -- demo
npm test
npm run validate:exhibits
```

For browser tests locally on Windows/macOS/Linux, run `npm run test:e2e -- --workers 2` (set `PLAYWRIGHT_CHANNEL=chrome` to reuse an existing Chrome installation).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PLUGIN-ADAPTERS.md](docs/PLUGIN-ADAPTERS.md), and [docs/COMPATIBILITY-MATRIX.md](docs/COMPATIBILITY-MATRIX.md) before authoring new trace adapters.

## First change

- **Documentation or UI.** Open a public page, record the route and expected behavior, then run its targeted browser test. Include a keyboard path or mobile screenshot when it helps review.
- **Trace import.** Use a documented source format and a small sample you are allowed to share. Add one fixture that proves the supported fields and one check that sensitive fields stay out of the result.
- **Integration.** Adapt an existing example to one observable assertion. Show a deliberate failing run and its corrected result in the PR.

Maintain attribution and disclose material AI assistance when the receiving project asks for it. If an issue already has a contributor or an active PR, discuss the work there before opening a competing change.
