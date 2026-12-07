import { useState } from "react";
import {
  benchmarkCatalog,
  runIndependentBenchmark,
  type IndependentBenchmarkReport,
} from "glitchmuseum-core";
import { bundles } from "../lib/catalog";
import { downloadJson } from "../lib/download";

export default function Benchmark() {
  const [results, setResults] = useState<ReturnType<typeof benchmarkCatalog>>();
  const [independent, setIndependent] = useState<IndependentBenchmarkReport>();
  const detected = results?.filter((result) => result.detected).length ?? 0;

  return (
    <section className="shell inner-page">
      <h1>Benchmark Lab</h1>
      <p className="page-intro">
        Verify deterministic detection across all catalog pairs and evaluate the
        offline anomaly engine against an independent 26-case held-out corpus
        (including hard negatives, ambiguous abstentions, and adversarial
        zero-LLM limits).
      </p>
      <p>
        Each catalog fixture is warmed up once and measured seven times. All
        timings describe this browser and device.
      </p>
      <div className="actions">
        <button
          className="button primary"
          onClick={() => setResults(benchmarkCatalog(bundles))}
        >
          Run catalog benchmark
        </button>
        <button
          className="button subtle"
          onClick={() => setIndependent(runIndependentBenchmark())}
        >
          Run independent benchmark (26 cases)
        </button>
      </div>

      {results && (
        <section className="detail-section" aria-label="Catalog benchmark results">
          <p role="status">
            {detected}/{results.length} pairs detected
          </p>
          <table className="workbench-table">
            <caption>Median check time in milliseconds</caption>
            <thead>
              <tr>
                <th scope="col">Exhibit</th>
                <th scope="col">Original</th>
                <th scope="col">Correction</th>
              </tr>
            </thead>
            <tbody>
              {results.map((result) => (
                <tr key={result.exhibitId}>
                  <th scope="row">{result.exhibitId}</th>
                  <td>
                    {result.failing.status.toUpperCase()}{" "}
                    <span className="measure">
                      {result.failing.medianMs?.toFixed(2)} ms
                    </span>
                  </td>
                  <td>
                    {result.corrected.status.toUpperCase()}{" "}
                    <span className="measure">
                      {result.corrected.medianMs?.toFixed(2)} ms
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            className="button subtle"
            onClick={() =>
              downloadJson("glitchmuseum-benchmark.json", {
                samples: 7,
                count: detected,
                cases: results,
              })
            }
          >
            Download benchmark results
          </button>
        </section>
      )}

      {independent && (
        <section
          className="detail-section"
          aria-label="Independent held-out benchmark"
        >
          <h2>Independent Held-Out Benchmark ({independent.totalCases} cases)</h2>
          <p>{independent.methodology}</p>
          <div className="kpi-grid">
            <div className="kpi-card">
              <span>Precision</span>
              <strong className="pass">
                {independent.metrics.precision.toFixed(3)}
              </strong>
            </div>
            <div className="kpi-card">
              <span>Recall</span>
              <strong>{independent.metrics.recall.toFixed(3)}</strong>
            </div>
            <div className="kpi-card">
              <span>F1 Score</span>
              <strong>{independent.metrics.f1.toFixed(3)}</strong>
            </div>
            <div className="kpi-card">
              <span>FP / FN / Abstain</span>
              <strong>
                {independent.metrics.falsePositives} /{" "}
                {independent.metrics.falseNegatives} /{" "}
                {Math.round(independent.metrics.abstentionRate * 100)}%
              </strong>
            </div>
          </div>

          <div className="table-scroll">
            <table className="workbench-table">
              <caption>Scalability profile (ms)</caption>
              <thead>
                <tr>
                  <th scope="col">Size</th>
                  <th scope="col">Events</th>
                  <th scope="col">Import</th>
                  <th scope="col">Analysis</th>
                  <th scope="col">Synthesis</th>
                </tr>
              </thead>
              <tbody>
                {independent.scalability.map((pt) => (
                  <tr key={pt.label}>
                    <th scope="row">{pt.label}</th>
                    <td>{pt.eventCount}</td>
                    <td>{pt.importMs.toFixed(2)} ms</td>
                    <td>{pt.analysisMs.toFixed(2)} ms</td>
                    <td>{pt.synthesisMs.toFixed(2)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="button subtle"
            onClick={() =>
              downloadJson("glitchmuseum-independent-benchmark.json", independent)
            }
          >
            Download independent benchmark JSON
          </button>
        </section>
      )}
    </section>
  );
}
