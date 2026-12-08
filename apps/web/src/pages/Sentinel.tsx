import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  GitCompare,
  Pause,
  Play,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  analyzeFixtureAnomalies,
  buildSafeSentinelReport,
  clusterSentinelAnomalies,
  compareEvidenceDetailed,
  createSentinelSessionRecord,
  evaluateGuardBaseline,
  importUniversalTrace,
  mergeSentinelSessions,
  parseJson,
  synthesizeRegressionContract,
  validateFixture,
  type Fixture,
  type GuardCheckResult,
  type SentinelAnalysis,
  type SentinelSessionRecord,
  type SynthesisResult,
} from "glitchmuseum-core";
import { CopyCode } from "../components/CopyCode";
import { bundles } from "../lib/catalog";
import { downloadJson } from "../lib/download";
import { setDiffHandoff } from "../lib/workspaceBridge";

interface LoadedSession {
  record: SentinelSessionRecord;
  analysis: SentinelAnalysis;
  fixture: Fixture;
}

const demoExhibitIds = ["GM-001", "GM-005", "GM-010", "GM-012"] as const;

export default function Sentinel() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<LoadedSession[]>([]);
  const [paused, setPaused] = useState(false);
  const [query, setQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const generation = useRef(0);
  const [selectedId, setSelectedId] = useState<string>();
  const [synthesis, setSynthesis] = useState<SynthesisResult>();
  const [compareTargetId, setCompareTargetId] = useState<string>("");
  const [inlineCheck, setInlineCheck] = useState<{
    targetLabel: string;
    alignedBefore: Fixture;
    alignedAfter: Fixture;
    diff: ReturnType<typeof compareEvidenceDetailed>;
    guard: GuardCheckResult;
  }>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function ingestFixture(
    fixture: Fixture,
    sourceFormat: string,
    sourceLabel: string,
  ) {
    if (paused) {
      setNotice("Sentinel ingestion is paused. Resume to ingest new traces.");
      return;
    }
    const analysis = analyzeFixtureAnomalies(fixture);
    const record = createSentinelSessionRecord(analysis, {
      sourceFormat,
      sourceLabel,
    });
    setSessions((prev) => {
      const merged = mergeSentinelSessions(
        prev.map((p) => p.record),
        [record],
        200,
      );
      if (merged.added === 0) {
        setNotice("Duplicate session skipped (matching SHA-256 fingerprint).");
        return prev;
      }
      setNotice(`Ingested session ${record.id} (${sourceFormat}).`);
      const retained = new Set(merged.sessions.map(session => session.sessionHash));
      return [...prev.filter(item => retained.has(item.record.sessionHash)), { record, analysis, fixture }];
    });
    setSelectedId(record.id);
    setSynthesis(undefined);
    setInlineCheck(undefined);
    setError("");
  }

  function loadDemoSessions() {
    if (paused) {
      setNotice("Resume Sentinel before loading demo sessions.");
      return;
    }
    const added: LoadedSession[] = [];
    for (const id of demoExhibitIds) {
      const bundle = bundles.find((b) => b.exhibit.id === id);
      if (!bundle) continue;
      const failFix = validateFixture({ ...bundle.failing, mode: "observed" });
      const analysis = analyzeFixtureAnomalies(failFix);
      const record = createSentinelSessionRecord(analysis, {
        sourceFormat: "synthetic-demo",
        sourceLabel: `${id} · ${bundle.exhibit.title} (synthetic)`,
      });
      added.push({ record, analysis, fixture: failFix });
    }
    const gm001 = bundles.find((b) => b.exhibit.id === "GM-001");
    if (gm001) {
      const cleanFix = validateFixture({ ...gm001.corrected, mode: "observed" });
      const cleanAnalysis = analyzeFixtureAnomalies(cleanFix);
      const cleanRecord = createSentinelSessionRecord(cleanAnalysis, {
        sourceFormat: "synthetic-demo",
        sourceLabel: "GM-001 · Verified clean run (synthetic)",
      });
      added.push({
        record: cleanRecord,
        analysis: cleanAnalysis,
        fixture: cleanFix,
      });
    }
    setSessions((prev) => {
      const existingHashes = new Set(prev.map((p) => p.record.sessionHash));
      const fresh = added.filter(
        (item) => !existingHashes.has(item.record.sessionHash),
      );
      return [...prev, ...fresh];
    });
    if (added[0]) setSelectedId(added[0].record.id);
    setSynthesis(undefined);
    setInlineCheck(undefined);
    setError("");
    setNotice(
      "Loaded 5 labeled synthetic demo sessions (4 failing patterns + 1 clean control).",
    );
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    if (paused) {
      setNotice("Sentinel ingestion is paused. Resume before importing files.");
      return;
    }
    setError("");
    const batch = generation.current;
    for (const file of Array.from(fileList)) {
      try {
        if (file.size > 1_048_576) {
          throw new Error("Trace file exceeds the 1 MiB safety limit.");
        }
        const text = await file.text();
        if (batch !== generation.current) return;
        let fixture: Fixture;
        let format: string;
        try {
          const parsed = parseJson(text);
          fixture = validateFixture(parsed);
          format = "glitchspec-fixture";
        } catch {
          const imported = importUniversalTrace(text, "GM-900001", "auto");
          fixture = imported.fixture;
          format = imported.provenance.sourceFormat;
        }
        ingestFixture(fixture, format, file.name);
      } catch (err) {
        if (batch !== generation.current) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not import trace file. Ensure valid JSON/JSONL within 1 MiB.",
        );
      }
    }
  }

  const visibleSessions = useMemo(() => {
    const term = query.trim().toLowerCase();
    return sessions.filter(({ record }) => {
      if (statusFilter !== "all" && record.status !== statusFilter) return false;
      if (
        severityFilter !== "all" &&
        record.highestSeverity !== severityFilter
      ) {
        return false;
      }
      if (!term) return true;
      return (
        record.id.toLowerCase().includes(term) ||
        record.sourceFormat.toLowerCase().includes(term) ||
        record.sourceLabel.toLowerCase().includes(term) ||
        record.anomalies.some((a) => a.category.toLowerCase().includes(term))
      );
    });
  }, [sessions, query, severityFilter, statusFilter]);

  const selected =
    sessions.find((s) => s.record.id === selectedId) ?? visibleSessions[0];

  const totals = useMemo(() => {
    const flagged = sessions.filter(
      (s) => s.record.status === "anomalies-detected",
    ).length;
    const anomalies = sessions.reduce(
      (sum, s) => sum + s.record.anomalyCount,
      0,
    );
    const safety = sessions.reduce((sum, s) => sum + s.record.safetyCount, 0);
    return { total: sessions.length, flagged, anomalies, safety };
  }, [sessions]);

  const clusters = useMemo(
    () => clusterSentinelAnomalies(sessions.map((s) => s.record)),
    [sessions],
  );

  function runSynthesize(item: LoadedSession) {
    const res = synthesizeRegressionContract(item.fixture, {
      exhibitId: item.fixture.exhibitId,
    });
    setSynthesis(res);
    setInlineCheck(undefined);
    const alt = sessions.find((s) => s.record.id !== item.record.id);
    setCompareTargetId(alt?.record.id ?? "");
  }

  function runInlineRegressionCheck(
    base: LoadedSession,
    synth: SynthesisResult,
    targetSessionId: string,
  ) {
    const target = sessions.find((s) => s.record.id === targetSessionId);
    if (!target) return;
    const alignedAfter = validateFixture({
      ...target.fixture,
      exhibitId: synth.exhibitId,
      mode: "observed",
    });
    const alignedBefore = validateFixture({
      ...base.fixture,
      exhibitId: synth.exhibitId,
      mode: "observed",
    });
    const diff = compareEvidenceDetailed(alignedBefore, alignedAfter, {
      contract: synth.bundle,
    });
    try {
      const initialGuard = evaluateGuardBaseline([synth.bundle], alignedBefore, []);
      const guard = evaluateGuardBaseline([synth.bundle], alignedAfter, [
        initialGuard.run,
      ]);
      setInlineCheck({
        targetLabel: target.record.sourceLabel,
        alignedBefore,
        alignedAfter,
        diff,
        guard,
      });
    } catch {
      setInlineCheck(undefined);
      setError("GlitchGuard needs a valid contract and complete observed evidence for both sessions.");
    }
  }

  function openInAgentDiff() {
    if (!selected || !synthesis) return;
    const target = sessions.find((s) => s.record.id === compareTargetId);
    const alignedBefore =
      inlineCheck?.alignedBefore ??
      validateFixture({
        ...selected.fixture,
        exhibitId: synthesis.exhibitId,
        mode: "observed",
      });
    const alignedAfter =
      inlineCheck?.alignedAfter ??
      (target
        ? validateFixture({
            ...target.fixture,
            exhibitId: synthesis.exhibitId,
            mode: "observed",
          })
        : synthesis.bundle.corrected);
    const handoffKey = setDiffHandoff({
      before: alignedBefore,
      after: alignedAfter,
      contract: synthesis.bundle,
      sourceLabel: `${selected.record.id} → ${target?.record.id ?? "synthesized twin"}`,
    });
    void navigate("/studio/compare", { state: { handoffKey } });
  }

  const currentStep =
    inlineCheck
      ? 4
      : synthesis
        ? 3
        : sessions.length > 0
          ? 2
          : 1;

  return (
    <section className="shell inner-page sentinel-page">
      <div className="section-head">
        <div>
          <p className="eyebrow">
            <span className="pixel" aria-hidden="true" />
            Regression Workspace · Opt-in Local-First Monitor
          </p>
          <h1>GlitchMuseum Sentinel</h1>
          <p className="page-intro">
            End-to-end offline workflow: ingest agent traces, triage anomalies
            and post-hoc safety risks, synthesize mutation-tested GlitchSpec
            contracts with explicit provenance, verify a candidate fix inline
            with Agent Diff and GlitchGuard, and export for CI—without
            re-uploading.
          </p>
        </div>
      </div>

      <ol className="workflow-stepper" aria-label="Regression workflow progress">
        {[
          { num: 1, label: "1. Ingest traces" },
          { num: 2, label: "2. Triage & safety" },
          { num: 3, label: "3. Synthesize & trust" },
          { num: 4, label: "4. Verify & export CI" },
        ].map((step) => {
          const state =
            currentStep > step.num
              ? "done"
              : currentStep === step.num
                ? "current"
                : "";
          return (
            <li key={step.num} className={state}>
              <span className="step-dot" aria-hidden="true">
                {currentStep > step.num ? "✓" : step.num}
              </span>
              <span>{step.label}</span>
            </li>
          );
        })}
      </ol>

      <div className="notice-banner" role="note">
        <strong>Browser memory vs. local watcher:</strong> This web workspace
        runs strictly in browser memory on files you select and never scans your
        disk. For opt-in live directory watching from a local{" "}
        <code>0.4.0-rc.4</code> checkout, run{" "}
        <code>npm run cli -- sentinel init --dir traces</code> then{" "}
        <code>npm run cli -- sentinel start</code>.
      </div>

      <div className="kpi-grid" aria-label="Sentinel summary metrics">
        <div className="kpi-card">
          <span>Sessions</span>
          <strong>{totals.total}</strong>
        </div>
        <div className="kpi-card">
          <span>Flagged</span>
          <strong className={totals.flagged > 0 ? "fail" : "pass"}>
            {totals.flagged}
          </strong>
        </div>
        <div className="kpi-card">
          <span>Anomalies</span>
          <strong>{totals.anomalies}</strong>
        </div>
        <div className="kpi-card">
          <span>Safety findings</span>
          <strong className={totals.safety > 0 ? "fail" : "pass"}>
            {totals.safety}
          </strong>
        </div>
      </div>

      <div className="actions sentinel-toolbar">
        <button
          type="button"
          className="button primary"
          onClick={loadDemoSessions}
        >
          <Sparkles size={16} aria-hidden="true" /> Load synthetic demo sessions
        </button>
        <label className="button subtle file-trigger">
          <Upload size={16} aria-hidden="true" /> Import local trace(s)
          <input
            type="file"
            multiple
            accept=".json,.jsonl,.ndjson,application/json"
            onChange={(e) => {
              void handleFiles(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
        </label>
        <button
          type="button"
          className="button subtle"
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? (
            <>
              <Play size={16} aria-hidden="true" /> Resume ingestion
            </>
          ) : (
            <>
              <Pause size={16} aria-hidden="true" /> Pause ingestion
            </>
          )}
        </button>
        {sessions.length > 0 && (
          <>
            <button
              type="button"
              className="button subtle"
              onClick={() =>
                downloadJson(
                  "glitchmuseum-sentinel-report.json",
                  buildSafeSentinelReport(sessions.map((s) => s.record)),
                )
              }
            >
              <Download size={16} aria-hidden="true" /> Export safe report
            </button>
            <button
              type="button"
              className="button text-button"
              onClick={() => {
                generation.current++;
                setCompareTargetId("");
                setError("");
                setSessions([]);
                setSelectedId(undefined);
                setSynthesis(undefined);
                setInlineCheck(undefined);
                setNotice("Cleared all in-memory Sentinel sessions.");
              }}
            >
              <Trash2 size={16} aria-hidden="true" /> Clear history
            </button>
          </>
        )}
      </div>

      {notice && (
        <p className="sentinel-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="fail" role="alert">
          {error}
        </p>
      )}

      {sessions.length > 0 ? (
        <>
          {clusters.length > 0 && (
            <section
              className="cluster-strip"
              aria-label="Recurring anomaly clusters"
            >
              <div className="cluster-strip-head">
                <h2>Recurring Anomaly Clusters ({clusters.length})</h2>
                <span className="muted-note">
                  Deduplicated across active in-memory sessions
                </span>
              </div>
              <div className="cluster-grid">
                {clusters.slice(0, 4).map((cluster) => (
                  <div
                    className="kpi-card"
                    key={`${cluster.category}-${cluster.classification}`}
                  >
                    <span>
                      {cluster.classification} · {cluster.affectedSessions}{" "}
                      session(s)
                    </span>
                    <strong>{cluster.category}</strong>
                    <small>{cluster.recommendedNextStep}</small>
                  </div>
                ))}
              </div>
            </section>
          )}
          <div className="filters sentinel-filters">
            <div className="filter-fields sentinel-filter-row">
              <label>
                Search sessions
                <input
                  type="search"
                  value={query}
                  placeholder="ID, format, anomaly category…"
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <label>
                Status
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  <option value="anomalies-detected">Anomalies detected</option>
                  <option value="inconclusive">Inconclusive</option>
                  <option value="clean">Clean</option>
                </select>
              </label>
              <label>
                Highest severity
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                >
                  <option value="all">All severities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                  <option value="none">None</option>
                </select>
              </label>
            </div>
          </div>

          <div className="sentinel-workspace">
            <ul className="sentinel-list" aria-label="Ingested Sentinel sessions">
              {visibleSessions.map(({ record }) => (
                <li key={record.id}>
                  <button
                    type="button"
                    aria-current={
                      selected?.record.id === record.id ? "true" : undefined
                    }
                    onClick={() => {
                      setSelectedId(record.id);
                      setSynthesis(undefined);
                      setInlineCheck(undefined);
                    }}
                  >
                    <div className="sentinel-list-head">
                      <strong>{record.id}</strong>
                      <span
                        className={`pill ${record.status === "clean" ? "pill-pass" : "pill-fail"}`}
                      >
                        {record.status === "clean"
                          ? "Clean"
                          : record.highestSeverity}
                      </span>
                    </div>
                    <small>{record.sourceLabel}</small>
                    <small>
                      {record.sourceFormat} · {record.eventCount} events ·{" "}
                      {record.anomalyCount} anomalies · {record.safetyCount}{" "}
                      safety
                    </small>
                  </button>
                </li>
              ))}
            </ul>

            {selected && (
              <div className="sentinel-detail">
                <div className="section-head">
                  <div>
                    <h2>{selected.record.sourceLabel}</h2>
                    <p className="fingerprint">
                      {selected.record.sessionHash} ·{" "}
                      {selected.record.sourceFormat}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => runSynthesize(selected)}
                  >
                    <Sparkles size={16} aria-hidden="true" /> Synthesize
                    regression test
                  </button>
                </div>

                <h3>
                  <AlertTriangle size={16} aria-hidden="true" /> Detected
                  anomalies ({selected.analysis.anomalies.length})
                </h3>
                {selected.analysis.anomalies.length > 0 ? (
                  <ul className="finding-list">
                    {selected.analysis.anomalies.map((item) => (
                      <li key={item.id}>
                        <div className="finding-head">
                          <strong>{item.category}</strong>
                          <span className="pill">{item.classification}</span>
                          <span className={`pill pill-${item.severity}`}>
                            {item.severity}
                          </span>
                        </div>
                        <p>{item.reason}</p>
                        <small>
                          Evidence:{" "}
                          {item.evidenceEventIds.join(", ") || "fixture"} ·
                          Remediation: {item.remediation}
                        </small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="pass">
                    <CheckCircle2 size={16} aria-hidden="true" /> No reliability
                    anomalies detected in this trace.
                  </p>
                )}

                <h3>
                  <ShieldAlert size={16} aria-hidden="true" /> Action Safety
                  Analyzer ({selected.analysis.safety.counts.total})
                </h3>
                <p className="muted-note">
                  {selected.analysis.safety.disclaimer}
                </p>
                {selected.analysis.safety.findings.length > 0 ? (
                  <ul className="finding-list">
                    {selected.analysis.safety.findings.map((finding) => (
                      <li key={finding.id}>
                        <div className="finding-head">
                          <strong>{finding.category}</strong>
                          <span className={`pill pill-${finding.severity}`}>
                            {finding.severity}
                          </span>
                          <span className="pill">
                            confidence: {finding.confidence}
                          </span>
                        </div>
                        <p>{finding.reason}</p>
                        <small>{finding.remediation}</small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="pass">
                    <CheckCircle2 size={16} aria-hidden="true" /> No risky
                    action patterns flagged.
                  </p>
                )}

                {selected.analysis.diagnosticGuidance.length > 0 && (
                  <>
                    <h3>
                      Diagnostic Guidance (
                      {selected.analysis.diagnosticGuidance.length})
                    </h3>
                    <ul className="finding-list">
                      {selected.analysis.diagnosticGuidance.map((item, idx) => (
                        <li key={`${item.kind}-${idx}`}>
                          <div className="finding-head">
                            <strong>{item.kind}</strong>
                            <span className="pill pill-info">advisory</span>
                          </div>
                          <p>{item.message}</p>
                          <small>
                            Recommended evidence: {item.recommendedEvidence}
                          </small>
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {synthesis && (
                  <section
                    className="detail-section synthesis-panel"
                    aria-label="Synthesized regression contract"
                  >
                    <div className="section-head">
                      <div>
                        <p className="eyebrow">
                          <Sparkles size={13} aria-hidden="true" />
                          Failure-to-Test Engine 3.1
                        </p>
                        <h3>Synthesized Regression Contract &amp; Provenance</h3>
                      </div>
                      <span
                        className={`pill ${
                          synthesis.contractQuality.status === "strong"
                            ? "pill-pass"
                            : "pill-warn"
                        }`}
                      >
                        quality: {synthesis.contractQuality.status}
                      </span>
                    </div>

                    <p className="muted-note">
                      {synthesis.verification.verificationNote}
                    </p>

                    <div
                      className="trust-matrix"
                      role="status"
                      aria-label="Verification provenance and contract quality"
                    >
                      <div className="trust-cell">
                        <span>Proof transition</span>
                        <strong
                          className={
                            synthesis.verification.proofValid ? "pass" : "warn"
                          }
                        >
                          {synthesis.verification.failing.status.toUpperCase()}{" "}
                          →{" "}
                          {synthesis.verification.corrected.status.toUpperCase()}{" "}
                          ·{" "}
                          {synthesis.verification.proofValid
                            ? "VERIFIED (FAIL → PASS)"
                            : "NEEDS REVIEW"}
                        </strong>
                      </div>
                      <div className="trust-cell">
                        <span>Verification tier</span>
                        <code>{synthesis.verification.verificationTier}</code>
                      </div>
                      <div className="trust-cell">
                        <span>Evidence origin</span>
                        <code>{synthesis.verification.evidenceOrigin}</code>
                      </div>
                      <div className="trust-cell">
                        <span>Authenticity (honest scope)</span>
                        <code>{synthesis.verification.authenticityStatus}</code>
                      </div>
                      <div className="trust-cell">
                        <span>Equivalence checks</span>
                        <strong>
                          {synthesis.contractQuality.equivalenceChecks.passed}/
                          {synthesis.contractQuality.equivalenceChecks.total}{" "}
                          passed
                        </strong>
                      </div>
                      <div className="trust-cell">
                        <span>Fault-injection mutants</span>
                        <strong>
                          {synthesis.contractQuality.mutationTesting.killed}/
                          {synthesis.contractQuality.mutationTesting.tested}{" "}
                          killed
                        </strong>
                      </div>
                    </div>

                    {(synthesis.contractQuality.overlySpecificWarnings.length >
                      0 ||
                      synthesis.contractQuality.weakContractWarnings.length >
                        0) && (
                      <ul className="finding-list">
                        {[
                          ...synthesis.contractQuality.overlySpecificWarnings,
                          ...synthesis.contractQuality.weakContractWarnings,
                        ].map((warning, idx) => (
                          <li key={`warn-${idx}`}>
                            <p>{warning}</p>
                          </li>
                        ))}
                      </ul>
                    )}

                    <ul className="finding-list">
                      {synthesis.rules.map((rule) => (
                        <li key={rule.id}>
                          <div className="finding-head">
                            <code>{rule.assertion.op}</code>
                            <span className="pill">{rule.classification}</span>
                          </div>
                          <p>{rule.propertyTested}</p>
                        </li>
                      ))}
                    </ul>

                    {sessions.length > 1 && (
                      <div
                        className="inline-verify-box"
                        aria-label="Inline regression verification"
                      >
                        <h4>
                          Step 4 · Verify Another Session Against This Contract
                        </h4>
                        <div className="actions">
                          <label>
                            Candidate run
                            <select
                              value={compareTargetId}
                              onChange={(e) => {
                                setCompareTargetId(e.target.value);
                                setInlineCheck(undefined);
                              }}
                            >
                              {sessions
                                .filter((s) => s.record.id !== selected.record.id)
                                .map((s) => (
                                  <option key={s.record.id} value={s.record.id}>
                                    {s.record.sourceLabel} ({s.record.status})
                                  </option>
                                ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            className="button primary"
                            disabled={!compareTargetId}
                            onClick={() =>
                              runInlineRegressionCheck(
                                selected,
                                synthesis,
                                compareTargetId,
                              )
                            }
                          >
                            Compare &amp; run GlitchGuard
                          </button>
                          <button
                            type="button"
                            className="button subtle"
                            onClick={openInAgentDiff}
                          >
                            <GitCompare size={15} aria-hidden="true" /> Open in
                            Agent Diff <ArrowRight size={14} aria-hidden="true" />
                          </button>
                        </div>
                        {inlineCheck && (
                          <p className="sentinel-notice" role="status">
                            Candidate <strong>{inlineCheck.targetLabel}</strong>
                            : Diff{" "}
                            <strong>
                              {inlineCheck.diff.direction.toUpperCase()}
                            </strong>{" "}
                            · GlitchGuard{" "}
                            <strong
                              className={
                                inlineCheck.guard.run.status === "pass"
                                  ? "pass"
                                  : "fail"
                              }
                            >
                              {inlineCheck.guard.run.status.toUpperCase()}
                            </strong>{" "}
                            (transition:{" "}
                            <code>
                              {inlineCheck.guard.run.contracts[0]?.transition}
                            </code>
                            )
                          </p>
                        )}
                      </div>
                    )}

                    <div className="actions" style={{ marginTop: "1rem" }}>
                      <button
                        type="button"
                        className="button primary"
                        onClick={() =>
                          downloadJson(
                            `${synthesis.exhibitId}-synthesized.json`,
                            synthesis.bundle,
                          )
                        }
                      >
                        <Download size={16} aria-hidden="true" /> Download
                        synthesized bundle
                      </button>
                      <button
                        type="button"
                        className="button subtle"
                        onClick={() =>
                          downloadJson(
                            `${synthesis.exhibitId}-evidence-manifest.json`,
                            synthesis.evidenceManifest,
                          )
                        }
                      >
                        <Download size={16} aria-hidden="true" /> Download
                        evidence manifest
                      </button>
                    </div>
                    <details style={{ marginTop: "0.9rem" }}>
                      <summary>CI Workflow YAML</summary>
                      <div style={{ marginTop: "0.6rem" }}>
                        <CopyCode
                          label="GitHub Actions workflow"
                          language="yaml"
                          code={synthesis.ciWorkflowYaml}
                        />
                      </div>
                    </details>
                  </section>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="empty-panel">
          <h2>Start with synthetic sessions or drop local traces</h2>
          <p>
            Click <strong>Load synthetic demo sessions</strong> to see Sentinel
            classify 4 recurring failure patterns plus 1 clean control and
            synthesize FAIL → PASS contracts, or import local JSON/JSONL traces
            from Claude Code, Codex, Gemini CLI, MCP, OTLP, LangGraph, EvalView,
            or AgentClash (up to 1 MiB per file, kept strictly in memory).
          </p>
        </div>
      )}
    </section>
  );
}
