import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  compareEvidence,
  compareEvidenceDetailed,
  compareFixtures,
  eventTypes,
  suggestEvidenceChecks,
  validateBundle,
  validateFixture,
} from "glitchmuseum-core";
import type { Bundle, EventDifference, Fixture } from "glitchmuseum-core";
import { CopyCode } from "../components/CopyCode";
import { bundles } from "../lib/catalog";
import { downloadJson } from "../lib/download";
import { readJsonFile } from "../lib/readJsonFile";
import { consumeDiffHandoff } from "../lib/workspaceBridge";

type Side = "before" | "after";
type Event = Fixture["events"][number];
const demo = bundles.find(({ exhibit }) => exhibit.id === "GM-001")!;

function isDifference(event: EventDifference) {
  return (
    event.status !== "matched" ||
    event.changedFields.length > 0 ||
    event.orderChanged
  );
}

function statusLabel(event: EventDifference) {
  if (event.status === "added") return "Added";
  if (event.status === "removed") return "Removed";
  if (event.status === "unpaired-before") return "Unpaired · before";
  if (event.status === "unpaired-after") return "Unpaired · after";
  if (event.changedFields.length > 0) return "Changed";
  return event.orderChanged ? "Reordered" : "Unchanged";
}

function statusTone(event: EventDifference) {
  if (event.status === "added") return "is-added";
  if (event.status === "removed") return "is-removed";
  if (event.changedFields.length > 0 || event.orderChanged) return "is-changed";
  return "";
}

function formatMetric(value: number | null, suffix = "") {
  return value === null ? "N/A" : `${value}${suffix}`;
}

function EventDetail({
  label,
  event,
}: {
  label: string;
  event?: Event | undefined;
}) {
  return (
    <div className="diff-event">
      <h3>{label}</h3>
      {event ? (
        <>
          <p>
            Event {event.order} · {event.type}
          </p>
          <p>{event.description}</p>
          <details>
            <summary>Event data</summary>
            <pre className="code-block" tabIndex={0}>
              {JSON.stringify(event, null, 2)}
            </pre>
          </details>
        </>
      ) : (
        <p>No matching event.</p>
      )}
    </div>
  );
}

export default function Compare() {
  const location = useLocation();
  const [contract, setContract] = useState<Bundle>();
  const [before, setBefore] = useState<Fixture>();
  const [after, setAfter] = useState<Fixture>();
  const [handoffNote, setHandoffNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [eventType, setEventType] = useState("");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const handoff = consumeDiffHandoff(location.state?.handoffKey);
    if (!handoff) return;
    setBefore(handoff.before);
    setAfter(handoff.after);
    setContract(handoff.contract);
    setHandoffNote(
      handoff.sourceLabel
        ? `Loaded in-memory from Sentinel (${handoff.sourceLabel})—no file re-upload required.`
        : "Loaded in-memory from Sentinel—no file re-upload required.",
    );
  }, []);

  const sameExhibit = before?.exhibitId === after?.exhibitId;
  const comparison = useMemo(
    () =>
      before && after && before.exhibitId === after.exhibitId
        ? compareFixtures(before, after)
        : undefined,
    [before, after],
  );
  const contractMatches =
    comparison && contract?.exhibit.id === comparison.exhibitId;
  const summary = useMemo(
    () =>
      before && after && comparison
        ? compareEvidence(before, after, contractMatches ? contract : undefined)
        : undefined,
    [before, after, comparison, contract, contractMatches],
  );
  const detailed = useMemo(
    () =>
      before && after && comparison
        ? compareEvidenceDetailed(before, after, {
            contract: contractMatches ? contract : undefined,
          })
        : undefined,
    [before, after, comparison, contract, contractMatches],
  );
  const changes = comparison?.events.filter(isDifference) ?? [];
  const visible = (showAll ? (comparison?.events ?? []) : changes).filter(
    (item) => !eventType || (item.after ?? item.before)?.type === eventType,
  );
  const suggestions = useMemo(
    () =>
      before && after && comparison ? suggestEvidenceChecks(before, after) : [],
    [before, after, comparison],
  );
  const selected = visible[index];

  async function load(file: File, side: Side) {
    setPending(true);
    setHandoffNote("");
    setError("");
    setIndex(0);
    const store = side === "before" ? setBefore : setAfter;
    store(undefined);
    try {
      store(validateFixture(await readJsonFile(file)));
    } catch {
      setError(
        `The ${side} file is invalid. Choose a GlitchSpec fixture with valid UTF-8 of at most 1 MiB.`,
      );
    } finally {
      setPending(false);
    }
  }

  async function loadContract(file: File) {
    setPending(true);
    setHandoffNote("");
    setError("");
    setContract(undefined);
    try {
      setContract(validateBundle(await readJsonFile(file)));
    } catch {
      setError("Choose a valid GlitchSpec contract bundle.");
    } finally {
      setPending(false);
    }
  }

  function example() {
    setContract(demo);
    setBefore(demo.failing);
    setAfter(demo.corrected);
    setHandoffNote("");
    setError("");
    setShowAll(false);
    setEventType("");
    setIndex(0);
  }

  function clear() {
    setContract(undefined);
    setBefore(undefined);
    setAfter(undefined);
    setHandoffNote("");
    setError("");
    setIndex(0);
  }

  function exportSummary() {
    if (summary) downloadJson("glitchmuseum-comparison.json", summary);
  }

  function exportDetailedSummary() {
    if (detailed) downloadJson("glitchmuseum-comparison-v2.json", detailed);
  }

  const candidate =
    selected?.status === "added" &&
    selected.after &&
    (selected.after.type === "test_finished" ||
      selected.after.type === "tool_result")
      ? selected.after
      : undefined;

  return (
    <section className="shell inner-page diff-page">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        Agent Diff 2.0 · Evidence-First Comparison
      </p>
      <h1>Agent Diff</h1>
      <p className="page-intro">
        Compare two GlitchSpec fixtures for the same exhibit. Events match by
        stable ID and type. Missing latency, token, or cost evidence is reported
        explicitly as N/A. Files and results stay in this tab.
      </p>
      {handoffNote && (
        <div className="notice-banner" role="note">
          <strong>Sentinel handoff:</strong> {handoffNote}
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          className="button primary"
          disabled={pending}
          onClick={example}
        >
          Try The Phantom Test
        </button>
        {(before || after) && (
          <button
            type="button"
            className="button text-button"
            disabled={pending}
            onClick={clear}
          >
            Clear fixtures
          </button>
        )}
      </div>
      <details
        className="builder diff-inputs"
        open={!comparison || pending || Boolean(error)}
      >
        <summary>Choose two fixtures and an optional contract</summary>
        <div className="builder-grid">
          {(["before", "after"] as const).map((side) => (
            <label key={side}>
              {side === "before" ? "Before fixture" : "After fixture"}
              <input
                type="file"
                accept=".json,application/json"
                disabled={pending}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) void load(file, side);
                }}
              />
              {(side === "before" ? before : after) && (
                <small>Fixture loaded</small>
              )}
            </label>
          ))}
        </div>
        <label>
          Optional contract bundle
          <input
            type="file"
            accept=".json,application/json"
            disabled={pending}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void loadContract(file);
            }}
          />
          {contract && <small>Contract loaded</small>}
        </label>
      </details>
      {comparison && contract && !contractMatches && (
        <p role="alert">
          The contract exhibit ID does not match these fixtures.
        </p>
      )}
      {pending && <p role="status">Reading fixture…</p>}
      {error && <p role="alert">{error}</p>}
      {before && after && !sameExhibit && (
        <p role="alert">Choose two fixtures for the same exhibit ID.</p>
      )}

      {comparison && detailed && (
        <section
          className="diff-results"
          aria-labelledby="diff-results-heading"
        >
          <div className="section-head">
            <div>
              <h2 id="diff-results-heading">
                Comparison{" "}
                <span
                  className={`pill ${
                    detailed.direction === "improved"
                      ? "pill-pass"
                      : detailed.direction === "regressed"
                        ? "pill-fail"
                        : ""
                  }`}
                >
                  {detailed.direction.toUpperCase()}
                </span>
              </h2>
              <p role="status">
                {changes.length}{" "}
                {changes.length === 1
                  ? "event difference"
                  : "event differences"}
                . Final state{" "}
                {comparison.finalStateChanged ? "changed" : "matches"}.
              </p>
              {comparison.initialStateChanged && (
                <p>The fixtures start from different states.</p>
              )}
            </div>
            <div className="actions">
              <button
                type="button"
                className="button subtle"
                onClick={exportSummary}
              >
                Download JSON summary
              </button>
              <button
                type="button"
                className="button subtle"
                onClick={exportDetailedSummary}
              >
                Download Diff 2.0 report
              </button>
            </div>
          </div>

          <div className="kpi-grid" aria-label="Comparison metrics">
            <div className="kpi-card">
              <span>Tool calls</span>
              <strong>
                {detailed.metrics.before.toolCallCount} →{" "}
                {detailed.metrics.after.toolCallCount}
              </strong>
              <small>Recorded tool invocations</small>
            </div>
            <div className="kpi-card">
              <span>Errors</span>
              <strong
                className={
                  detailed.metrics.after.errorCount <
                  detailed.metrics.before.errorCount
                    ? "pass"
                    : detailed.metrics.after.errorCount >
                        detailed.metrics.before.errorCount
                      ? "fail"
                      : ""
                }
              >
                {detailed.metrics.before.errorCount} →{" "}
                {detailed.metrics.after.errorCount}
              </strong>
              <small>Error-bearing receipts</small>
            </div>
            <div className="kpi-card">
              <span>Latency</span>
              <strong
                className={
                  detailed.metrics.before.totalDurationMs === null &&
                  detailed.metrics.after.totalDurationMs === null
                    ? "kpi-na"
                    : ""
                }
              >
                {formatMetric(detailed.metrics.before.totalDurationMs, "ms")} →{" "}
                {formatMetric(detailed.metrics.after.totalDurationMs, "ms")}
              </strong>
              <small>
                {detailed.metrics.before.totalDurationMs === null &&
                detailed.metrics.after.totalDurationMs === null
                  ? "Not recorded in fixtures"
                  : "Observed duration"}
              </small>
            </div>
            <div className="kpi-card">
              <span>Tokens / Cost</span>
              <strong
                className={
                  detailed.metrics.before.totalTokens === null &&
                  detailed.metrics.after.totalTokens === null
                    ? "kpi-na"
                    : ""
                }
              >
                {formatMetric(detailed.metrics.before.totalTokens)} →{" "}
                {formatMetric(detailed.metrics.after.totalTokens)}
              </strong>
              <small>
                {detailed.metrics.before.totalTokens === null &&
                detailed.metrics.after.totalTokens === null
                  ? "Not recorded in fixtures"
                  : "Observed token usage"}
              </small>
            </div>
          </div>

          {summary?.assessment && (
            <details className="diff-suggestion">
              <summary>
                Contract checks · {summary.assessment.before.toUpperCase()} to{" "}
                {summary.assessment.after.toUpperCase()} ({detailed.summary.fixedChecks}{" "}
                fixed, {detailed.summary.regressedChecks} regressed)
              </summary>
              <ul>
                {summary.assessment.checks.map((check) => (
                  <li key={check.id}>
                    <code>{check.id}</code> {check.before ? "PASS" : "FAIL"} to{" "}
                    {check.after ? "PASS" : "FAIL"}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="diff-controls">
            <label>
              <input
                type="checkbox"
                checked={showAll}
                onChange={(event) => {
                  setShowAll(event.currentTarget.checked);
                  setIndex(0);
                }}
              />{" "}
              Show unchanged events
            </label>
            <label>
              Event type
              <select
                value={eventType}
                onChange={(event) => {
                  setEventType(event.currentTarget.value);
                  setIndex(0);
                }}
              >
                <option value="">All event types</option>
                {eventTypes.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
            {selected && (
              <div className="actions">
                <button
                  type="button"
                  className="button subtle"
                  disabled={index === 0}
                  onClick={() => setIndex(index - 1)}
                >
                  Previous event
                </button>
                <span>
                  {index + 1} of {visible.length}
                </span>
                <button
                  type="button"
                  className="button subtle"
                  disabled={index + 1 === visible.length}
                  onClick={() => setIndex(index + 1)}
                >
                  Next event
                </button>
              </div>
            )}
          </div>
          {!visible.length && <p>No events match the current filters.</p>}
          {suggestions.length > 0 && (
            <details>
              <summary>Rules suggested from paired evidence</summary>
              <ul>
                {suggestions.map(({ assertion, reason }) => (
                  <li key={assertion.id}>{reason}</li>
                ))}
              </ul>
              <button
                className="button subtle"
                onClick={() =>
                  downloadJson(
                    "glitchmuseum-suggested-checks.json",
                    suggestions,
                  )
                }
              >
                Download suggested rules
              </button>
            </details>
          )}
          {selected && (
            <>
              <p
                className={`diff-status ${statusTone(selected)}`}
                aria-live="polite"
              >
                {statusLabel(selected)}
                {selected.changedFields.length > 0 &&
                  ` · ${selected.changedFields.join(", ")}`}
                {selected.orderChanged &&
                  selected.changedFields.length > 0 &&
                  " · order changed"}
              </p>
              {selected.elapsedDeltaMs !== undefined && (
                <p>
                  Elapsed time from first event · {selected.elapsedDeltaMs} ms
                  change
                </p>
              )}
              <div className="diff-pair">
                <EventDetail label="Before" event={selected.before} />
                <EventDetail label="After" event={selected.after} />
              </div>
              {candidate && (
                <div className="diff-suggestion">
                  <h3>Candidate check</h3>
                  <p>
                    Require the added {candidate.type} event if your runner
                    assigns it a stable ID. This event appears only in the
                    second fixture.
                  </p>
                  <CopyCode
                    label="Candidate GlitchSpec assertion"
                    language="json"
                    code={JSON.stringify(
                      {
                        op: "eventExists",
                        id: "required-receipt",
                        description: "A recorded result exists",
                        event: { id: candidate.id, type: candidate.type },
                      },
                      null,
                      2,
                    )}
                  />
                  <Link className="text-link" to="/studio">
                    Edit assertions in Studio
                  </Link>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </section>
  );
}
