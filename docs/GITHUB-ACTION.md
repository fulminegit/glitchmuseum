# Run a regression in GitHub Actions

Commit a GlitchSpec bundle with its fingerprint. In your own CI job, generate an observed fixture using your runner's trusted hooks. The fixture and bundle must be JSON files inside the job workspace.

```yaml
permissions:
  contents: read
jobs:
  observed:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803
        with:
          persist-credentials: false
      - run: node ./test/emit-observed.mjs > observed.json
      - id: regression
        uses: fulminegit/glitchmuseum@v0.2.0
        with:
          bundle: test/contract.json
          observed: observed.json
```

The version reference becomes available when the release is tagged. For production workflows, pin its commit SHA. The action validates both inputs through the same CLI used locally and emits 0 for a pass, 1 for a regression and 2 for invalid evidence. For valid inputs the `report` output contains the path to the evaluator report. The action avoids logging raw evidence. If you choose to upload the report, review the data it contains and use an explicit artifact policy. The composite action uses Node 24, Bash and a lockfile whose artifacts are downloaded with lifecycle scripts disabled. The release archives are integrity-pinned and are publicly available from GitHub.

See the [independent consumer](../examples/programmatic-api/) for an evidence generator that you can adapt. Use `node verify.ts --emit-observed` inside that example to produce the fixture.

## Publish the report as a short-lived artifact

The `report` output is the only reliable way to locate the file: the action writes it inside the runner's temporary directory, so a fixed path will not find it. [glitchmuseum-report-artifact.yml](../examples/ci-integration/glitchmuseum-report-artifact.yml) is the complete workflow.

```yaml
- id: regression
  uses: fulminegit/glitchmuseum@v0.2.0
  with:
    bundle: test/contract.json
    observed: observed.json
- name: Upload the report
  if: always() && steps.regression.outputs.report != ''
  uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4
  with:
    name: glitchmuseum-report
    path: ${{ steps.regression.outputs.report }}
    retention-days: 3
    if-no-files-found: error
```

Three details keep the upload from changing what the job reports:

- **Short retention.** `retention-days: 3` keeps the file only as long as a review needs it; the default is 90 days. Raise it only when your process keeps artifacts longer.
- **Preserved job status.** The evaluation step still fails the job on a regression. The steps that read the report run with `if: always()`, so the upload and the summary happen after a failure without a `continue-on-error` that would turn the job green.
- **Explicit summary selection.** Write the fields a reviewer needs into `$GITHUB_STEP_SUMMARY` instead of echoing the file: the exhibit ID, the revision, the status, the assertion counts and the failed assertion descriptions. The `detail` strings and the fingerprints stay in the artifact.

The action writes a report only for exit code 0 and 1. Invalid evidence exits with 2 and produces no report, so the guarded upload step is skipped and the job fails on the evaluation step.
