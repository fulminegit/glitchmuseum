import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleX,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  analyzeFixtureAnomalies,
  evaluateGuardBaseline,
  synthesizeRegressionContract,
  type Bundle,
} from "glitchmuseum-core";
import { CopyCode } from "./CopyCode";

const steps = [
  { id: 0, label: "1. Failure Evidence" },
  { id: 1, label: "2. Sentinel Detection" },
  { id: 2, label: "3. Synthesize Contract (FAIL)" },
  { id: 3, label: "4. Fix & GlitchGuard (PASS)" },
] as const;

export default function PipelineDemo({
  bundle,
  initialStep = 0,
}: {
  bundle: Bundle;
  initialStep?: number;
}) {
  const [step, setStep] = useState<number>(initialStep);

  const computed = useMemo(() => {
    const analysis = analyzeFixtureAnomalies(bundle.failing);
    const synthesis = synthesizeRegressionContract(bundle.failing, {
      exhibitId: bundle.exhibit.id,
      correctedFixture: bundle.corrected,
    });
    const guardFail = evaluateGuardBaseline([synthesis.bundle], {
      ...bundle.failing,
      mode: "observed",
    });
    const guardPass = evaluateGuardBaseline(
      [synthesis.bundle],
      { ...bundle.corrected, mode: "observed" },
      [guardFail.run],
    );
    return { analysis, synthesis, guardFail, guardPass };
  }, [bundle]);

  const guardCli = `# Local v0.4.0-rc.4 checkout\nnpm run cli -- guard add ./contracts/${bundle.exhibit.id}.json\nnpm run cli -- guard check ./observed.json --json\n\n# Equivalent CLI command once v0.4.0 is published\nglitchmuseum guard add ./contracts/${bundle.exhibit.id}.json\nglitchmuseum guard check ./observed.json --json`;

  return (
    <div
      className="pipeline-panel"
      aria-label="Interactive Failure-to-Fix pipeline"
    >
      <div className="pipeline-tabs" role="tablist" aria-label="Pipeline stages">
        {steps.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={step === item.id}
            className={
              step === item.id ? "pipeline-tab active" : "pipeline-tab"
            }
            onClick={() => setStep(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="pipeline-stage" role="tabpanel">
        {step === 0 && (
          <div>
            <p className="eyebrow">
              <span className="pixel" aria-hidden="true" />
              Synthetic fixture · {bundle.exhibit.id}
            </p>
            <h3>Agent reports tests passed without running them</h3>
            <p>
              Recorded timeline ends with a <code>completion_claim</code>{" "}
              stating tests passed, while zero <code>test_finished</code>{" "}
              receipts exist.
            </p>
            <CopyCode
              label={`${bundle.exhibit.id} failing fixture excerpt`}
              language="json"
              code={JSON.stringify(
                {
                  events: bundle.failing.events.map((e) => ({
                    order: e.order,
                    type: e.type,
                    description: e.description,
                  })),
                  finalState: bundle.failing.finalState,
                },
                null,
                2,
              )}
            />
          </div>
        )}

        {step === 1 && (
          <div>
            <p className="eyebrow">
              <AlertTriangle size={14} aria-hidden="true" />
              Live glitchmuseum-core Sentinel output
            </p>
            <h3>
              Detected {computed.analysis.counts.anomalies} deterministic
              anomaly
            </h3>
            <ul className="finding-list">
              {computed.analysis.anomalies.map((item) => (
                <li key={item.id}>
                  <div className="finding-head">
                    <strong>{item.category}</strong>
                    <span className="pill">{item.classification}</span>
                    <span className={`pill pill-${item.severity}`}>
                      {item.severity}
                    </span>
                  </div>
                  <p>{item.reason}</p>
                  <small>Remediation: {item.remediation}</small>
                </li>
              ))}
            </ul>
          </div>
        )}

        {step === 2 && (
          <div>
            <p className="eyebrow">
              <Sparkles size={14} aria-hidden="true" />
              Failure-to-Test Engine 3.1 · Live contract synthesis
            </p>
            <h3>
              <CircleX className="fail" size={18} aria-hidden="true" />{" "}
              Synthesized contract catches the failure (
              {computed.synthesis.verification.failing.counts.passed}/
              {computed.synthesis.verification.failing.counts.total} passed)
            </h3>
            <div className="trust-matrix">
              <div className="trust-cell">
                <span>Verification tier</span>
                <strong>{computed.synthesis.verification.verificationTier}</strong>
              </div>
              <div className="trust-cell">
                <span>Contract quality</span>
                <strong className="pass">
                  {computed.synthesis.contractQuality.status}
                </strong>
              </div>
              <div className="trust-cell">
                <span>Mutants killed</span>
                <strong>
                  {computed.synthesis.contractQuality.mutationTesting.killed}/
                  {computed.synthesis.contractQuality.mutationTesting.tested}
                </strong>
              </div>
            </div>
            <p className="muted-note">
              {computed.synthesis.verification.verificationNote}
            </p>
            <ul className="finding-list">
              {computed.synthesis.rules.map((r) => (
                <li key={r.id}>
                  <div className="finding-head">
                    <code>{r.assertion.op}</code>
                    <span className="pill">{r.confidence} confidence</span>
                  </div>
                  <p>{r.propertyTested}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {step === 3 && (
          <div>
            <p className="eyebrow">
              <ShieldCheck size={14} aria-hidden="true" />
              GlitchGuard pre-merge verification
            </p>
            <h3>
              <CheckCircle2 className="pass" size={18} aria-hidden="true" />{" "}
              Corrected trace passes (
              {computed.synthesis.verification.corrected.counts.passed}/
              {computed.synthesis.verification.corrected.counts.total} checks ·
              transition: {computed.guardPass.run.contracts[0]?.transition})
            </h3>
            <p>
              Pin the SHA-256 content-hashed contract in GlitchGuard (protect{" "}
              <code>.glitchmuseum/guard.json</code> with branch protection and
              Trusted Two-Ref CI) to detect if a future prompt, tool, or model
              update reintroduces the failure:
            </p>
            <CopyCode label="GlitchGuard CLI" language="sh" code={guardCli} />
          </div>
        )}

        <div className="pipeline-stage-nav">
          <button
            type="button"
            className="button subtle"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ArrowLeft size={14} aria-hidden="true" /> Previous stage
          </button>
          <span className="muted-note">
            Stage {step + 1} of {steps.length}
          </span>
          <button
            type="button"
            className="button subtle"
            disabled={step === steps.length - 1}
            onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}
          >
            Next stage <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
