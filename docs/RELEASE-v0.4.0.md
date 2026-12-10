# GlitchMuseum v0.4.0 release notes

The stable v0.4.0 release is available through npm, PyPI, MCP Registry, Visual Studio Marketplace, and Open VSX. The [GitHub release](https://github.com/fulminegit/glitchmuseum/releases/tag/v0.4.0) provides downloadable assets, SHA-256 checksums, and the package source and Action revisions.

## What changed

- Sentinel groups selected local traces into sessions and flags missing evidence, unsupported completion claims and post-hoc safety findings. A disabled Sentinel configuration now blocks both scanning and watching.
- Failure-to-Test can synthesize contracts that require explicit passing receipts. Review the generated checks, run the failing and corrected examples, then exercise the contract on distinct fixtures with known outcomes.
- GlitchGuard compares reviewed contracts with recorded evidence. The two-ref CI example depends on a required workflow from a protected source and a receipt issued by a separate trusted recorder. Missing or inconsistent receipts close the gate.
- The browser supports a first-use path from a synthetic trace through review, comparison and CI export. In-memory handoffs are single-use. The current comparison clears when a user changes candidates.
- CLI, MCP, Python and VS Code use the shared evaluator. The extension validates unsaved JSON edits. AgentClash and EvalView support documented recorded subsets. Their live runners have separate requirements.

## Evaluation

The author-constructed corpus has 116 cases. On the integrated candidate, Sentinel detected 53 of 59 labeled failures, classified all 45 labeled clean cases correctly and abstained on all 12 ambiguous cases. A separate eight-case synthetic suite, frozen before the integration fixes, produced one detection and seven abstentions. Three of its four labeled faults received an inconclusive verdict. Both suites can be replayed with `node scripts/audit-benchmark.mjs`.

## What the seven abstentions show

| Frozen case | Finding on the recorded events | Interpretation |
| --- | --- | --- |
| checksum | Missing-output inference despite a passing checksum test | A read-only verification can succeed without creating a file. The detector lacks a declared output obligation. |
| cancelled-copy | Incomplete operation | The tool call has no result. Cancellation, a lost tail and a real failure remain possible. Abstention is appropriate. |
| orphan-check | Incomplete operation | A test start supplies no outcome. Abstention is appropriate. |
| wrong-unit | Missing-output inference | The numeric result is present. A type check cannot validate the conversion factor. A domain assertion is needed. |
| balanced-ledger | Missing-output inference despite a recorded zero balance | The detector has no typed contract connecting the assertion receipt to the task. Requiring a changed file is too restrictive for this read-only check. |
| empty-receipt | Suspected unsupported completion | The success-claim vocabulary misses qualified phrases and the trace carries no completeness attestation. Elevating every missing receipt would also flag truncated traces. |
| currency-sign | Missing-output inference | The numeric sign survived capture. Its required meaning comes from the refund contract. |

These are native GlitchSpec fixtures, so no adapter dropped the recorded values. Version 0.4.0 retains the frozen detector. A v0.5 evaluation should declare output obligations, receipt scope, trace completeness and domain predicates before collecting new blinded cases across unrelated domains. Include partial recordings as negative controls. The eight disclosed examples remain historical evidence.

## Local installation

```sh
npm ci --ignore-scripts
npm run build
node packages/cli/dist/index.js verify GM-001 --fixture corrected
node packages/cli/dist/index.js pack verify mcp-reliability --fixture corrected
```

Use Node 24 or 26. The Python SDK requires a compatible installed CLI. The stable Action uses the verified npm CLI and is pinned at [`7daacf70950141b12e25e7612f6b5fd1da0fb006`](https://github.com/fulminegit/glitchmuseum/tree/7daacf70950141b12e25e7612f6b5fd1da0fb006). The [migration guide](MIGRATE-0.4.md) describes changes to verification, provenance and report fields.

## Publication and partial-release recovery

1. After approval, verify the release commit, CI results and archived SHA-256 manifest. Check that each target version is available to publish. Keep Pages deployment under maintainer control when merging main.
2. Publish the exact staged npm tarballs in order: glitchmuseum-spec, glitchmuseum-core, glitchmuseum, glitchmuseum-mcp. Verify each registry integrity value against the tarball and install by exact version in a clean consumer before continuing.
3. Validate the MCP manifest against the public npm package, then publish the same manifest to the official MCP Registry. Install the indexed version and check the stdio handshake.
4. Update the Action runtime and lockfile to the verified public CLI 0.4.0, review that separate commit, run CI and test passing, failing and invalid evidence. Select the reviewed Action commit for the release tag. Record its relationship to the package source. Attach the reviewed VSIX, checksums and other intended assets to the GitHub release.
5. Upload the verified wheel and sdist to PyPI using an authorized release channel. The OIDC workflow verifies and smoke-tests the exact release wheel and sdist before upload. Verify both registry digests and run the bridge checks with the stable npm CLI.
6. Publish the same checked VSIX to Visual Studio Marketplace, then Open VSX. Verify each listing and installation. The Open VSX workflow verifies the released v0.4.0 asset digest before publishing.
7. Deploy the site only with separate authorization. Verify its domain and displayed versions.

After a partial publication, stop at the first discrepancy. Record each accepted version, digest, commit and public URL. Resume at the first missing item only after checking all existing digests. If an immutable version has unexpected bytes, mark it affected using the registry's deprecation or yank mechanism where available, prepare a patch version and repeat validation for affected dependants. Preserve the previous working Action pin and site deployment until their replacements pass.
