# Migrating from GlitchMuseum v0.3.0 to v0.4.0

GlitchMuseum v0.4.0 is designed to be **non-breaking** for GlitchSpec 1.0.0 contracts, paired fixtures, and existing CLI/API/MCP/Python consumers.

## What stays compatible

- **GlitchSpec `1.0.0`**: All 11 assertion operators, JSON Schemas (`packages/spec`), and SHA-256 canonicalization rules are unchanged.
- **Exhibit IDs & fingerprints (`GM-001` through `GM-009`)**: Byte-for-byte identical.
- **Existing CLI commands & exit codes**: `verify`, `validate`, `list`, `show`, `export`, `compare`, `suggest`, `import-trace`, `import-otlp`, `export-otlp`, `pack`, `registry`, `benchmark`, `bridge` keep their exact flags and 0/1/2 exit codes.
- **Existing TypeScript, Python, MCP, and VS Code APIs**: All v0.3.0 exports and tool names remain available.

## Notable behavioral improvements

1. **Privacy-hardened Lab Markdown summary**: `Download Markdown summary` in the web Lab now emits numbered assertion labels (`check-1`, `check-2`) instead of author-chosen assertion IDs to prevent accidental leakage of sensitive strings placed in assertion identifiers.
2. **Expanded catalog & packs**: Three clearly labeled synthetic exhibits (`GM-010`, `GM-011`, `GM-012`) were added; `tool-reliability` and `instruction-integrity` packs bumped to `1.1.0`.
3. **Expanded MCP Chaos Lab**: `scenarios` now contains 20 scenarios (the original 12 plus 8 new fault modes) and adds `runChaosSuite`.

## New v0.4.0 capabilities to adopt

- **Quickstart**: `glitchmuseum demo` and `glitchmuseum init --ci`
- **Sentinel**: `glitchmuseum sentinel init|scan|start|status|pause|resume|stop|report|purge` and `#/sentinel`
- **Failure-to-Test Engine 2.0**: `glitchmuseum synthesize <failing.json>` and `synthesizeRegressionContract()`
- **Action Safety Analyzer**: `glitchmuseum safety <fixture.json>` and `analyzeActionSafety()`
- **Universal Trace Importer 2.0**: `glitchmuseum import-universal`, `glitchmuseum adapters`, `importUniversalTrace()`, `registerTraceAdapter()`
- **Agent Diff 2.0**: `glitchmuseum compare --detailed` and `compareEvidenceDetailed()`
- **Deterministic Runner**: `glitchmuseum run-suite` and `runDeterministicSuite()`

### Independent audit candidate

The legacy independent-observation boolean is always false for offline synthesis. Use `verificationTier`, `validationScope` and `authenticityStatus` for their separate meanings. The origin `observed-with-declared-hashes` records a caller declaration. Shareable Sentinel summaries omit session hashes. Local session identifiers now cover the full observed fixture. Previously stored session IDs remain readable until retention or purge. Use a matching v0.4.0 evaluator for contracts containing a passing-receipt selector. The v0.4.0 GitHub Action uses the matching evaluator. Pin it to [the verified release commit](https://github.com/fulminegit/glitchmuseum/tree/7daacf70950141b12e25e7612f6b5fd1da0fb006).
