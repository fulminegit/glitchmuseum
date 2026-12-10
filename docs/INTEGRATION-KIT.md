# Integration kit

Start with Node.js 24 or 26 and an empty directory. Install the pinned CLI from npm. Both checks run locally.

```sh
npm init -y
npm install --save-dev --save-exact glitchmuseum@0.4.0
npx --no-install glitchmuseum verify GM-001 --fixture corrected
npx --no-install glitchmuseum verify GM-001 --fixture failing
```

The corrected fixture passes all three rules. The failing fixture misses evidence of the claimed test run and exits 1. Exit 2 means invalid input. Keep the report and bundle next to the code that produces the evidence.

## Check evidence from your own software

Copy the [TypeScript consumer directory](../examples/programmatic-api/) into an independent project. It includes a pinned contract and a program that generates an observed fixture as it computes an export receipt. Install the CLI as above, then run these commands from that directory.

```sh
npm install --save-exact glitchmuseum-core@0.2.0
node verify.ts --emit-observed > observed.json
npx --no-install glitchmuseum verify ./export-contract.json --observed ./observed.json --json
node verify.ts --emit-observed --regression > observed.json
npx --no-install glitchmuseum verify ./export-contract.json --observed ./observed.json --json
```

Use a UTF-8 shell for redirection, such as Bash or PowerShell 7. Run `python emit_observed.py` or `python emit_observed.py --regression` instead of the corresponding Node command to generate equivalent evidence with the Python standard library. The healthy run records a receipt and passes. The deliberate regression omits it and exits 1. The JSON shows the failing assertion and the missing signal.

Call `runAssertions(bundle, observedFixture)` directly in TypeScript if you already have both values in memory. Treat operational errors as failed CI checks. See the [GitHub Action](GITHUB-ACTION.md) and [FastMCP example](../examples/mcp/) to reuse the pattern.

## Open formats

GlitchSpec ships JSON Schema for portable validation. OpenTelemetry and OpenInference can supply useful spans and tool events, but a mapping must define which explicit events support each assertion. The evaluator does not infer a verdict from an entire span. A community adapter can start with one sanitized tool result paired with its enclosing completion event. JUnit is a candidate for CI presentation. Keep the JSON report as the complete machine-readable result.
