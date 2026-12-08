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
        uses: fulminegit/glitchmuseum@v0.3.0
        with:
          bundle: test/contract.json
          observed: observed.json
```

For production workflows, pin the release commit SHA. The action validates both inputs through the same CLI used locally and emits 0 for a pass, 1 for a regression and 2 for invalid evidence. For valid inputs the `report` output contains the path to the evaluator report. The action avoids logging raw evidence. If you choose to upload the report, review the data it contains and use an explicit artifact policy. The composite action uses Node 24, Bash and a lockfile that pins the integrity of the npm archives. Lifecycle scripts are disabled.

See the [independent consumer](../examples/programmatic-api/) for an evidence generator that you can adapt. Use `node verify.ts --emit-observed` inside that example to produce the fixture.

The action also exposes a `junit` output. The JUnit report uses numbered assertions.
Keep the evaluator's separate JSON report private if it contains details
that should stay in the job workspace.

## Publish the report as a short-lived artifact

The `report` output is the only reliable way to locate the file: the action writes it inside the runner's temporary directory, so a fixed path will not find it. The report itself holds contract text, assertion IDs, `detail` strings, fingerprints and a runner path, and the contract author controls some of that text, so do not upload it or print from it. Build a new file that holds only a fixed verdict and counts, and use that file for both the summary and the upload. [glitchmuseum-report-artifact.yml](../examples/ci-integration/glitchmuseum-report-artifact.yml) is the complete workflow.

```yaml
- id: regression
  uses: fulminegit/glitchmuseum@1bd8ddf984291ca43604437ef0188881e8e8a9d3 # v0.3.0
  with:
    bundle: test/contract.json
    observed: observed.json
- name: Select the shareable counts
  id: shareable
  if: always() && steps.regression.outputs.report != ''
  env:
    REPORT: ${{ steps.regression.outputs.report }}
  run: |
    set -uo pipefail
    out="$RUNNER_TEMP/glitchmuseum-shareable.json"
    if jq -ces '
      if length != 1 then error("Expected one regression report")
      else .[0] | .results
        | if type == "array" and length > 0 and all(.[]; (.passed | type) == "boolean")
          then length as $total
            | (map(select(.passed)) | length) as $passed
            | ($total - $passed) as $failed
            | {status: (if $failed == 0 then "pass" else "fail" end),
               counts: {total: $total, passed: $passed, failed: $failed}}
          else error("Invalid regression report") end
      end
    ' "$REPORT" > "$out" 2>/dev/null; then
      echo "file=$out" >> "$GITHUB_OUTPUT"
    else
      rm -f "$out"
      echo "::error::The regression report could not be summarised. Nothing was shared."
      exit 1
    fi
- name: Write the counts to the job summary
  if: always() && steps.shareable.outputs.file != ''
  env:
    SHAREABLE: ${{ steps.shareable.outputs.file }}
  run: |
    set -euo pipefail
    {
      echo "### GlitchMuseum regression check"
      echo
      jq -r '"\(.counts.passed)/\(.counts.total) assertions passed (\(.status))."' "$SHAREABLE"
    } >> "$GITHUB_STEP_SUMMARY"
- name: Upload the shareable counts
  if: always() && steps.shareable.outputs.file != ''
  uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4
  with:
    name: glitchmuseum-report
    path: ${{ steps.shareable.outputs.file }}
    retention-days: 3
    if-no-files-found: error
```

The pinned commit is the one the `v0.3.0` tag points to. Five details keep the upload small and the job status honest:

- **Counts only.** The shareable file holds `status` (`pass` or `fail`) and the numbers `total`, `passed` and `failed`, all derived from the report's boolean `passed` flags. The exhibit ID, revision, assertion IDs, operators, descriptions, `detail` strings, fingerprints, file paths and trace content stay out of the artifact and the job summary.
- **Fixed summary wording.** The summary reads like `2/2 assertions passed (pass).` and is built from the shareable file only.
- **Fixed error for a malformed report.** The filter fails unless there is exactly one report whose `results` is a non-empty array of boolean `passed` flags. The step then prints one fixed message, hides the parser output, and sets no output, so nothing is uploaded and the raw report never reaches the log.
- **Short retention.** `retention-days: 3` keeps the file only as long as a review needs it; the default is 90 days.
- **Preserved job status.** The evaluation step still fails the job on a regression. The steps that read the report run with `if: always()`, so the upload and the summary happen after a failure without a `continue-on-error` that would turn the job green.

If you need per-assertion rows, use the position in the `results` array as the number and keep only the boolean flag. Never copy an assertion ID into a public output.

The action writes a report only for exit code 0 and 1. Invalid evidence exits with 2 and produces no report, so the guarded steps are skipped, no artifact is uploaded and the job fails on the evaluation step.

## Updating the Action

Open a pull request against `main` when changing the Action or its lockfile.
GitHub requires the three operating-system checks and the three Python
compatibility checks before merging. If `main` advances, update the pull
request branch and wait for CI on the updated revision. Maintainers can
merge their own pull requests after these checks pass.
