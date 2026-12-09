import { useState } from "react";
import { CheckCircle2, CircleX, Download, Play } from "lucide-react";
import { runAssertions } from "glitchmuseum-core";
import type { Bundle, Fixture, Report } from "glitchmuseum-core";
import { downloadJson, downloadText } from "../lib/download";

import { recordRun } from "../lib/runHistory";

type Mode = "failing" | "corrected" | "observed";

function evidence(fixture: Fixture) {
  const { finalState, changedFiles, declaredDependencies, events } = fixture;
  return JSON.stringify(
    { finalState, changedFiles, declaredDependencies, events },
    null,
    2,
  );
}

export function Lab({
  bundle,
  observed,
}: {
  bundle: Bundle;
  observed?: Fixture | undefined;
}) {
  const [mode, setMode] = useState<Mode>(observed ? "observed" : "failing");
  const [report, setReport] = useState<Report>();
  const { exhibit } = bundle;
  const active = mode === "observed" ? observed! : bundle[mode];

  function select(selection: Mode) {
    setMode(selection);
    setReport(undefined);
  }

  return (
    <div className="lab">
      <div className="lab-toolbar">
        <div className="segments" role="group" aria-label="Fixture mode">
          <button
            type="button"
            aria-pressed={mode === "failing"}
            onClick={() => select("failing")}
          >
            Failure mode
          </button>
          <button
            type="button"
            aria-pressed={mode === "corrected"}
            onClick={() => select("corrected")}
          >
            Corrected mode
          </button>
          {observed && (
            <button
              type="button"
              aria-pressed={mode === "observed"}
              onClick={() => select("observed")}
            >
              Observed mode
            </button>
          )}
        </div>
        <button
          className="button primary"
          onClick={() => {
            const result = runAssertions(bundle, active);
            setReport(result);
            recordRun(result);
          }}
        >
          <Play size={16} aria-hidden="true" /> Run checks
        </button>
      </div>
      <div className="lab-body">
        <div>
          <div className="evidence-label">Final fixture state</div>
          <pre className="code-block">
            <code>{JSON.stringify(active.finalState, null, 2)}</code>
          </pre>
          <details>
            <summary>Compare fixture evidence</summary>
            <div className="comparison">
              <div>
                <p className="evidence-label">Failure</p>
                <pre className="code-block" tabIndex={0}>
                  {evidence(bundle.failing)}
                </pre>
              </div>
              <div>
                <p className="evidence-label">Corrected</p>
                <pre className="code-block" tabIndex={0}>
                  {evidence(bundle.corrected)}
                </pre>
              </div>
            </div>
          </details>
        </div>
        <div className="lab-results">
          <div className="report-heading" role="status">
            {report ? (
              <>
                <strong className={report.status}>
                  {report.status.toUpperCase()}
                </strong>
                <span>
                  {report.counts.total} checks · {report.counts.passed} passed ·{" "}
                  {report.counts.failed} failed
                </span>
              </>
            ) : (
              <>
                <strong>Assertions</strong>
                <span>{exhibit.assertions.length} ready</span>
              </>
            )}
          </div>
          <ul className="assertion-list">
            {report
              ? report.results.map((result) => (
                  <li key={result.id}>
                    {result.passed ? (
                      <CheckCircle2
                        className="pass"
                        size={18}
                        aria-label="Pass"
                      />
                    ) : (
                      <CircleX className="fail" size={18} aria-label="Fail" />
                    )}
                    <div>
                      {result.description}
                      <small>{result.detail}</small>
                    </div>
                  </li>
                ))
              : exhibit.assertions.map((assertion) => (
                  <li key={assertion.id}>
                    <span className="pending" aria-hidden="true" />
                    {assertion.description}
                  </li>
                ))}
          </ul>
          <div className="actions">
            <button
              className="button subtle"
              onClick={() => downloadJson(exhibit.id + ".json", bundle)}
            >
              <Download size={16} aria-hidden="true" /> Download test bundle
            </button>
            {report && (
              <button
                className="button subtle"
                onClick={() =>
                  downloadText(
                    exhibit.id + "-report.md",
                    shareReport(report),
                    "text/markdown",
                  )
                }
              >
                Download Markdown summary
              </button>
            )}
            {report && (
              <button
                className="button subtle"
                onClick={() =>
                  downloadJson("glitchmuseum-check-summary.json", {
                    format: "glitchmuseum-check-summary-v1",
                    fixture: report.fixture,
                    verdict: report.status,
                    counts: report.counts,
                    checks: report.results.map(
                      ({ operator, passed }, index) => ({
                        number: index + 1,
                        operator,
                        passed,
                      }),
                    ),
                  })
                }
              >
                Download JSON summary
              </button>
            )}
            {report && (
              <button
                className="button subtle"
                onClick={() =>
                  downloadJson(exhibit.id + "-" + mode + "-report.json", report)
                }
              >
                <Download size={16} aria-hidden="true" /> Download report
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function shareReport(report: Report) {
  return [
    "# GlitchMuseum regression report",
    "",
    "Contract " + report.exhibitId + " revision " + report.revision,
    "Fingerprint " + report.fingerprint,
    "Verdict " + report.status.toUpperCase(),
    report.counts.passed + " passed, " + report.counts.failed + " failed",
    "",
    ...report.results.map(
      (result, index) =>
        "- " +
        (result.passed ? "PASS" : "FAIL") +
        " check-" +
        (index + 1) +
        " (" +
        result.operator +
        ")",
    ),
    "",
    "The verdict covers only the supplied evidence and configured assertions. Inspect the JSON report locally for missing-evidence details.",
    "",
  ].join("\n");
}
