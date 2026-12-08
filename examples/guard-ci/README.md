# GlitchGuard trusted evidence gate

This consumer example evaluates JSON from a public pull request using the base commit's lockfile, evaluator and contracts. Install an exact compatible CLI in the consumer's protected package-lock.json and commit a reviewed GlitchGuard baseline. During candidate testing, use locally built tarballs. The public 0.3.0 CLI does not implement GlitchGuard.

Configure the repository or organization ruleset to require this workflow **from a protected source**. A workflow selected solely by its job name can be changed by the pull request. Protect the base, the workflow source and the dedicated `guard-receipts` branch against writes from contributors and PR jobs. Verify these settings in the intended repository before treating the job as a merge gate.

An independent trusted recorder must capture evidence for the exact proposed commit in a separately isolated job. After verifying capture completeness it records `receipts/<40-character-head-sha>.json` on the protected receipt branch. The JSON has exactly the intended commit in `commit`, the lowercase SHA-256 digest of the evidence bytes in `sha256`, and `status: "complete"`. A maintainer can provision the receipt out of band. The reviewing job never creates receipts. Giving an untrusted PR the recorder's credentials defeats this boundary.

The job reads three bounded regular Git blobs. It rejects missing evidence, incomplete receipts, hash mismatches and changed contract trees before running the base evaluator. PR scripts, dependency files and workflow edits do not enter the evaluation process when the required-workflow source is protected. Only numbered outcomes and counts enter successful check logs. A missing recorder leaves this gate closed.

For intentional baseline changes use a separately reviewed baseline maintenance change with an explicit, audited ruleset exception restricted to designated maintainers. Record the old and new fingerprints, rationale, reviewed failing and corrected evidence, and reviewer. Restore ordinary enforcement before evaluating subsequent changes. A CODEOWNERS approval alone does not turn a failing comparison green.
