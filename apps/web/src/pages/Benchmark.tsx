import { useState } from "react";
import {
  benchmarkCatalog,
  runIndependentBenchmark,
  runVersionedEvalCorpusV1,
  type IndependentBenchmarkReport,
  type VersionedEvalCorpusReport,
} from "glitchmuseum-core";
import { bundles } from "../lib/catalog";
import { downloadJson } from "../lib/download";

export default function Benchmark() {
  const [results, setResults] = useState<ReturnType<typeof benchmarkCatalog>>();
  const [independent, setIndependent] = useState<IndependentBenchmarkReport>();
  const [corpus, setCorpus] = useState<VersionedEvalCorpusReport>();
  const detected = results?.filter((result) => result.detected).length ?? 0;

  return (
    <section className="shell inner-page">
      <h1>Benchmark Lab</h1>
      <p className="page-intro">
        Verify deterministic detection across all catalog pairs and evaluate the
        offline anomaly engine against our versioned 116-case internal corpus
        (7 frozen splits, explicitly author-constructed—not third-party
        validation) and the 26-case scalability suite.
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
          onClick={() => setCorpus(runVersionedEvalCorpusV1())}
        >
          Run 116-case corpus (v1.1.0)
        </button>
        <button
          className="button subtle"
          onClick={() => setIndependent(runIndependentBenchmark())}
        >
          Run 26-case scalability suite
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

      {corpus && (
        <section
          className="detail-section"
          aria-label="Versioned evaluation corpus"
        >
          <h2>
            Versioned Internal Evaluation Corpus v{corpus.corpusVersion} (
            {corpus.totalCases} cases)
          </h2>
          <p className="muted-note">{corpus.authorshipNotice}</p>
          <div className="kpi-grid">
            <div className="kpi-card">
              <span>Precision (95% CI)</span>
              <strong className="pass">
                {corpus.overall.precision.toFixed(3)}
              </strong>
              <small>
                [{corpus.overall.precisionCI95.lower.toFixed(2)},{" "}
                {corpus.overall.precisionCI95.upper.toFixed(2)}]
              </small>
            </div>
            <div className="kpi-card">
              <span>Strict Recall (95% CI)</span>
              <strong>{corpus.overall.recall.toFixed(3)}</strong>
              <small>
                [{corpus.overall.recallCI95.lower.toFixed(2)},{" "}
                {corpus.overall.recallCI95.upper.toFixed(2)}]
              </small>
            </div>
            <div className="kpi-card">
              <span>Specificity / F1</span>
              <strong>
                {corpus.overall.specificity.toFixed(3)} /{" "}
                {corpus.overall.f1.toFixed(3)}
              </strong>
            </div>
            <div className="kpi-card">
              <span>Total Cov. / Abstain</span>
              <strong>
                {Math.round(corpus.overall.totalCoverage * 100)}% /{" "}
                {Math.round(corpus.overall.totalAbstentionRate * 100)}%
              </strong>
              <small>
                Non-ambiguous cov.:{" "}
                {Math.round(corpus.overall.nonAmbiguousCoverage * 100)}% · FP:{" "}
                {corpus.overall.fp} · FN: {corpus.overall.fn}
              </small>
            </div>
          </div>

          <div className="table-scroll">
            <table className="workbench-table">
              <caption>Results across {corpus.bySplit.length} frozen evaluation splits</caption>
              <thead>
                <tr>
                  <th scope="col">Split</th>
                  <th scope="col">Cases</th>
                  <th scope="col">TP / FP / TN / FN</th>
                  <th scope="col">Precision</th>
                  <th scope="col">Recall</th>
                </tr>
              </thead>
              <tbody>
                {corpus.bySplit.map((s) => (
                  <tr key={s.split}>
                    <th scope="row">{s.split}</th>
                    <td>{s.total}</td>
                    <td>
                      {s.tp} / {s.fp} / {s.tn} / {s.fn}
                    </td>
                    <td>{s.precision.toFixed(3)}</td>
                    <td>{s.recall.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {corpus.errorAnalysis.length > 0 && (
            <>
              <h3>
                Documented Misses / Limits ({corpus.errorAnalysis.length})
              </h3>
              <ul className="finding-list">
                {corpus.errorAnalysis.map((err) => (
                  <li key={err.id}>
                    <div className="finding-head">
                      <strong>
                        {err.id} ({err.split})
                      </strong>
                      <span className="pill">{err.outcome}</span>
                    </div>
                    <p>{err.title}</p>
                    <small>{err.preDeclaredRationale}</small>
                  </li>
                ))}
              </ul>
            </>
          )}

          <button
            className="button subtle"
            onClick={() =>
              downloadJson("glitchmuseum-eval-corpus-v1.json", corpus)
            }
          >
            Download 100-case corpus report JSON
          </button>
        </section>
      )}

      {independent && (
        <section
          className="detail-section"
          aria-label="Internal 26-case scalability suite"
        >
          <h2>Internal 26-Case Suite & Scalability ({independent.totalCases} cases)</h2>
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
