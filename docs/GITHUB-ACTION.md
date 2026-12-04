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

The `report` output is the only reliable way to locate the file: the action writes it inside the runner's temporary directory, so a fixed path will not find it. The report itself holds assertion descriptions, `detail` strings, fingerprints and a runner path, so do not upload it as is. Copy an explicit allowlist of fields into a new file and upload that file. [glitchmuseum-report-artifact.yml](../examples/ci-integration/glitchmuseum-report-artifact.yml) is the complete workflow.

```yaml
- id: regression
  uses: fulminegit/glitchmuseum@8b2d727df3e0ef09356749e3d633158e8ae23bac # v0.2.0
  with:
    bundle: test/contract.json
    observed: observed.json
- name: Select the shareable fields
  id: shareable
  if: always() && steps.regression.outputs.report != ''
  env:
    REPORT: ${{ steps.regression.outputs.report }}
  run: |
    set -euo pipefail
    out="$RUNNER_TEMP/glitchmuseum-shareable.json"
    jq '{
      exhibitId, revision, status,
      counts: {total: .counts.total, passed: .counts.passed, failed: .counts.failed},
      results: [.results[] | {id, operator, passed}]
    }' "$REPORT" > "$out"
    echo "file=$out" >> "$GITHUB_OUTPUT"
- name: Upload the shareable report
  if: always() && steps.shareable.outputs.file != ''
  uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4
  with:
    name: glitchmuseum-report
    path: ${{ steps.shareable.outputs.file }}
    retention-days: 3
    if-no-files-found: error
```

The pinned commit is the one the `v0.2.0` tag points to. Four details keep the upload small and the job status honest:

- **Allowlist.** The shareable file has the exhibit ID, the revision, the status, the counts, and for each assertion its ID, operator and pass flag. Descriptions, `detail` strings, fingerprints, file paths and trace content stay out of the artifact and the job summary.
- **Same selection in the summary.** The workflow writes the job summary from the shareable file, so it lists failed assertions by ID and operator only.
- **Short retention.** `retention-days: 3` keeps the file only as long as a review needs it; the default is 90 days. Raise it only when your process keeps artifacts longer.
- **Preserved job status.** The evaluation step still fails the job on a regression. The steps that read the report run with `if: always()`, so the upload and the summary happen after a failure without a `continue-on-error` that would turn the job green.

The action writes a report only for exit code 0 and 1. Invalid evidence exits with 2 and produces no report, so the guarded steps are skipped, no artifact is uploaded and the job fails on the evaluation step.
