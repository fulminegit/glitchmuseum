import { useMemo, useState } from "react";
import { Download, Play } from "lucide-react";
import {
  createFaultScenario,
  runChaosSuite,
  scenarios,
  type ChaosFault,
  type ChaosSuiteReport,
} from "glitchmuseum-core";
import { Lab } from "../components/Lab";
import { bundles, repositoryUrl } from "../lib/catalog";
import { downloadJson } from "../lib/download";

const template = bundles.find(({ exhibit }) => exhibit.id === "GM-005")!;

export default function Chaos() {
  const [fault, setFault] = useState<ChaosFault>("timeout");
  const [seed, setSeed] = useState(42);
  const [suite, setSuite] = useState<ChaosSuiteReport>();

  const scenario = useMemo(
    () => createFaultScenario(template, fault, { seed }),
    [fault, seed],
  );

  return (
    <section className="shell inner-page">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        MCP Chaos Lab 2.0 · 20 Seeded Faults + Clean Controls
      </p>
      <h1>MCP Chaos Lab</h1>
      <p className="page-intro">
        Model 20 synthetic MCP tool failures in paired fixtures, run seeded
        ground-truth evaluations against clean control cases, and check whether
        the handoff acknowledges each failure.
      </p>
      <div className="builder-grid">
        <label>
          Synthetic scenario
          <select
            value={fault}
            onChange={(event) => {
              const key = event.currentTarget.value;
              if (Object.hasOwn(scenarios, key))
                setFault(key as ChaosFault);
            }}
          >
            {Object.entries(scenarios).map(([key, item]) => (
              <option value={key} key={key}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Deterministic seed
          <input
            type="number"
            value={seed}
            min={0}
            max={999999}
            onChange={(event) => {
              const n = Number(event.currentTarget.value);
              if (Number.isInteger(n) && n >= 0) setSeed(n);
            }}
          />
        </label>
      </div>

      <section className="detail-section" aria-label="Scenario checks">
        <p>
          Inspect, run, and download the paired fixtures. The scenario models
          recorded data and runs entirely in this page.
        </p>
        <Lab key={scenario.exhibit.id + "-" + seed} bundle={scenario} />
      </section>

      <section className="detail-section" aria-label="Full Chaos Suite">
        <div className="section-head">
          <div>
            <h2>Seeded Ground-Truth Suite (20 Faults + 20 Clean Controls)</h2>
            <p>
              Measures True Positives, False Positives, True Negatives, and
              False Negatives deterministically in browser memory.
            </p>
          </div>
          <div className="actions">
            <button
              type="button"
              className="button primary"
              onClick={() => setSuite(runChaosSuite(template, { seed }))}
            >
              <Play size={16} aria-hidden="true" /> Run full chaos suite
            </button>
            {suite && (
              <button
                type="button"
                className="button subtle"
                onClick={() =>
                  downloadJson(`glitchmuseum-chaos-seed-${suite.seed}.json`, suite)
                }
              >
                <Download size={16} aria-hidden="true" /> Export suite report
              </button>
            )}
          </div>
        </div>
        {suite && (
          <div className="kpi-grid" role="region" aria-label="Chaos suite metrics">
            <div className="kpi-card">
              <span>True Positives</span>
              <strong className="pass">{suite.metrics.truePositives}</strong>
            </div>
            <div className="kpi-card">
              <span>False Positives</span>
              <strong className={suite.metrics.falsePositives > 0 ? "fail" : "pass"}>
                {suite.metrics.falsePositives}
              </strong>
            </div>
            <div className="kpi-card">
              <span>True Negatives</span>
              <strong className="pass">{suite.metrics.trueNegatives}</strong>
            </div>
            <div className="kpi-card">
              <span>F1 Score</span>
              <strong className="pass">{suite.metrics.f1.toFixed(3)}</strong>
            </div>
          </div>
        )}
      </section>

      {repositoryUrl && (
        <a
          className="text-link"
          href={repositoryUrl + "/tree/main/examples/mcp"}
        >
          Run the separate FastMCP client example
        </a>
      )}
    </section>
  );
}
