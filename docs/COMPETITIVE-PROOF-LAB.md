# Competitive Proof Lab

## What the local checks measure

| Engineering question | Evidence | Limitation |
| --- | --- | --- |
| Can a maintainer turn a recorded failure into a portable regression test? | Run the interop example below, review the synthesized checks, then verify recorded failing and corrected fixtures using the shared evaluator. | A passing synthetic twin demonstrates the rule on that pair. Domain correctness requires additional fixtures and domain-specific assertions. |
| Can CI reject a changed baseline or incomplete evidence? | The CLI regression suite covers changed hashes, missing evidence and inconclusive runs. The consumer workflow reads Git objects and binds a proposed trace to a protected receipt. | Running the example as a required check depends on a protected workflow source and a separately trusted evidence producer. |
| Can an analyst inspect a trace locally? | Static browser analysis uses a production CSP with `connect-src 'none'`. CLI, MCP stdio and the Python bridge process local fixtures. Synthetic canaries exercise shareable report projections. | Editable projects, raw inputs, manifests with linkable hashes and detailed local exports need review before sharing. |

## Comparison with other projects

The EvalView and AgentClash checks cover specific recorded data formats. EvalView's pinned example contains multiple evaluations. Five of six extracted traces had importable steps. AgentClash's published run envelope describes tool lifecycle events the importer can normalize. See the pinned upstream records and the exact subsets in the [compatibility matrix](COMPATIBILITY-MATRIX.md).

The audit did not measure comparative latency, price, setup effort or detection quality for EvalView, AgentClash, Promptfoo or Agentest. To compare those outcomes, run matched labeled cases, record versions, preserve abstentions and publish per-case results. The historical GlitchMuseum benchmark and the additional frozen audit suite use different samples.

## Reproduce the local checks

```sh
npm run build
node examples/interop-adapter/verify.mjs
node scripts/audit-benchmark.mjs
node packages/cli/dist/index.js benchmark --corpus
npm test -- packages/core/tests/independent-audit.test.ts packages/cli/tests/rc4-cli.test.ts
```
