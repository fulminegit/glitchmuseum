import { lazy, Suspense, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  GitCompare,
  Github,
  Play,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import { CopyCode } from "../components/CopyCode";
import { ExhibitCard } from "../components/ExhibitCard";
import { Lab } from "../components/Lab";
import { bundles, exhibitRoute, repositoryUrl } from "../lib/catalog";

const Artifact = lazy(() =>
  import("../components/Artifact").then(({ Artifact }) => ({
    default: Artifact,
  })),
);
const PipelineDemo = lazy(() => import("../components/PipelineDemo"));

const demo = bundles.find(({ exhibit }) => exhibit.id === "GM-001")!;
const featuredIds = ["GM-001", "GM-013", "GM-010"];
const featured = featuredIds
  .map((id) => bundles.find(({ exhibit }) => exhibit.id === id))
  .filter((b): b is NonNullable<typeof b> => Boolean(b));

const loopStages = [
  { num: "01", label: "Failure", detail: "Observed agent run" },
  { num: "02", label: "Evidence", detail: "Allowlisted timeline" },
  { num: "03", label: "Analysis", detail: "Anomalies & safety" },
  { num: "04", label: "Contract", detail: "GlitchSpec 1.0.0" },
  { num: "05", label: "Verify", detail: "FAIL → PASS proof" },
  { num: "06", label: "CI Gate", detail: "Offline exit 0/1/2" },
] as const;

const capabilities = [
  {
    icon: ShieldCheck,
    meta: "Sentinel 2.1 · Opt-in",
    title: "Local trace monitoring & post-hoc Action Safety",
    body: "Ingest traces from 13 formats in browser memory or watch a local folder via CLI. Deduplicate by SHA-256 hash, cluster recurring failures, and flag post-hoc safety risks without sending data to external APIs.",
    to: "/sentinel",
    cta: "Open Sentinel",
  },
  {
    icon: Sparkles,
    meta: "Failure-to-Test 3.1",
    title: "Synthesize mutation-checked GlitchSpec contracts",
    body: "Convert a failing trace into a SHA-256 content-hashed regression contract with explicit verification provenance, equivalence checks, mutation kill rates, and a portable EvidenceManifest.",
    to: "/studio",
    cta: "Open Studio",
  },
  {
    icon: GitCompare,
    meta: "Agent Diff 2.0",
    title: "Evidence-first comparison with honest N/A reporting",
    body: "Compare tool calls, error deltas, assertion transitions, latency, and token evidence side by side. Missing metrics stay explicitly N/A instead of fabricated numbers.",
    to: "/studio/compare",
    cta: "Compare traces",
  },
  {
    icon: Zap,
    meta: "Chaos & Benchmark Labs",
    title: "20 seeded MCP faults & 116-case internal corpus",
    body: "Test timeouts, malformed JSON, retry storms, and auth failures against clean controls, or run the author-constructed 116-case evaluation corpus with 95% Wilson intervals.",
    to: "/lab/benchmark",
    cta: "Inspect benchmarks",
  },
] as const;

const pipelinePreviews = [
  {
    step: 0,
    tag: "Stage 01 · Input",
    title: "Failure Evidence",
    summary: "Inspect the recorded GM-001 timeline claiming tests passed with zero test_finished receipts.",
  },
  {
    step: 1,
    tag: "Stage 02 · Detect",
    title: "Sentinel Analysis",
    summary: "Run glitchmuseum-core offline to flag deterministic anomalies and safety findings.",
  },
  {
    step: 2,
    tag: "Stage 03 · Contract",
    title: "Synthesize (FAIL)",
    summary: "Generate a GlitchSpec 1.0.0 contract with mutation testing and explicit provenance.",
  },
  {
    step: 3,
    tag: "Stage 04 · Gate",
    title: "GlitchGuard (PASS)",
    summary: "Verify the corrected run transitions FAIL → PASS and export the CI check command.",
  },
] as const;

const quickstartSnippets = [
  {
    id: "npm",
    label: "CLI v0.3.0 (npm)",
    caption: "Published stable CLI on npm (Node.js 24+)",
    note: "Runs the published v0.3.0 evaluator offline against bundled exhibits with CI exit codes 0 / 1 / 2.",
    code: `npm install --save-dev --save-exact glitchmuseum@0.3.0\nnpx --no-install glitchmuseum verify GM-001 --fixture failing\nnpx --no-install glitchmuseum verify GM-001 --fixture corrected`,
  },
  {
    id: "local-rc",
    label: "v0.4.0-rc.4 (Local)",
    caption: "From a local v0.4.0-rc.4 repository checkout (not yet on npm)",
    note: "Exercises Sentinel, Failure-to-Test 3.1, GlitchGuard, Doctor, and the 116-case internal corpus locally.",
    code: `npm ci && npm run build\nnpm run cli -- demo\nnpm run cli -- doctor\nnpm run cli -- benchmark --corpus`,
  },
  {
    id: "ts",
    label: "TypeScript",
    caption: "Shared strict TypeScript evaluator",
    note: "Zero paid LLM APIs and identical evaluation semantics across Node.js and browser bundles.",
    code: `import { reportJson, runAssertions } from "glitchmuseum-core";\n\nconst report = runAssertions(bundle, observedFixture);\nprocess.stdout.write(reportJson(report));\nprocess.exitCode = report.status === "pass" ? 0 : 1;`,
  },
  {
    id: "mcp",
    label: "MCP / Python",
    caption: "Local stdio MCP server & Python SDK bridge",
    note: "Published v0.3.0 packages; local v0.4.0-rc.4 builds expose 13 bridge operations and Sentinel tools.",
    code: `# MCP stdio server (v0.3.0)\nnpx --yes glitchmuseum-mcp@0.3.0\n\n# Python wrapper (v0.3.0)\npython -m pip install glitchmuseum==0.3.0`,
  },
] as const;

export function Home() {
  const [artifactOpen, setArtifactOpen] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<number>(0);
  const [qsTab, setQsTab] = useState<(typeof quickstartSnippets)[number]["id"]>("npm");

  const activeSnippet =
    quickstartSnippets.find((item) => item.id === qsTab) ?? quickstartSnippets[0];

  function openPipeline(stage = 0) {
    setPipelineStage(stage);
    setPipelineOpen(true);
  }

  return (
    <>
      <section className="hero shell">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="pixel" aria-hidden="true" />
            Open Source · Offline · Zero Paid APIs
          </p>
          <h1>Turn AI agent failures into reproducible regression tests.</h1>
          <p className="hero-lede">
            Capture tool-call evidence, detect deterministic anomalies and
            post-hoc safety risks, synthesize SHA-256 content-hashed GlitchSpec
            contracts, and gate merges offline across browser, CLI, MCP, Python,
            VS Code, and CI.
          </p>
          <div className="actions">
            <button
              className="button primary"
              type="button"
              onClick={() => {
                document.getElementById("home-demo")?.focus();
              }}
            >
              Try the live test <ArrowDown size={16} aria-hidden="true" />
            </button>
            <Link className="button subtle" to="/sentinel">
              <ShieldCheck size={16} aria-hidden="true" /> Open Sentinel
            </Link>
            {repositoryUrl && (
              <a className="button subtle" href={repositoryUrl}>
                <Github size={16} aria-hidden="true" /> View source
              </a>
            )}
          </div>
          <div className="hero-meta-strip">
            <span>15 paired exhibits</span>
            <span>13 trace formats</span>
            <span>Free · Apache-2.0 &amp; CC BY 4.0</span>
          </div>
        </div>

        <section className="hero-demo" aria-labelledby="home-demo">
          <div className="hero-demo-heading">
            <div>
              <p>{demo.exhibit.id} · Synthetic fixture · Live evaluator</p>
              <h2 id="home-demo" tabIndex={-1}>
                {demo.exhibit.title}
              </h2>
            </div>
            <Link className="text-link" to={exhibitRoute(demo.exhibit)}>
              View timeline <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <p className="hero-demo-instruction">
            An agent reports tests passed without running them. Execute both
            fixtures below using the shared browser evaluator.
          </p>
          <Lab bundle={demo} />
        </section>
      </section>

      <div className="loop-band" aria-label="Core regression workflow">
        <ol className="shell loop-strip">
          {loopStages.map((stage) => (
            <li key={stage.num}>
              <span className="loop-step-head">
                <span className="loop-step-num">{stage.num}</span>
                <strong>{stage.label}</strong>
              </span>
              <span>{stage.detail}</span>
            </li>
          ))}
        </ol>
      </div>

      <section
        className="shell section home-workflow"
        aria-labelledby="pipeline-heading"
      >
        <div className="section-head">
          <div>
            <p className="eyebrow">
              <span className="pixel" aria-hidden="true" />
              Live Browser Engine
            </p>
            <h2 id="pipeline-heading">
              Inspect the full Failure → Contract → CI loop
            </h2>
            <p>
              Execute the real <code>glitchmuseum-core</code> Sentinel analyzer,
              Failure-to-Test Engine 3.1, and GlitchGuard transition check right
              in this tab—no account, network call, or mock response.
            </p>
          </div>
        </div>

        <div className="pipeline-showcase">
          <div className="pipeline-showcase-head">
            <div>
              <p className="eyebrow">
                <span className="pixel" aria-hidden="true" />
                End-to-end interactive trace · {demo.exhibit.id}
              </p>
              <h3>
                From unsupported completion claim to verified GlitchGuard gate
              </h3>
            </div>
            <button
              type="button"
              className={pipelineOpen ? "button subtle" : "button primary"}
              onClick={() => openPipeline(pipelineStage)}
            >
              <Play size={15} aria-hidden="true" />
              Walk through the live Failure → Sentinel → Contract → GlitchGuard
              pipeline
            </button>
          </div>
          <div className="pipeline-showcase-body">
            {!pipelineOpen ? (
              <div className="pipeline-preview-steps">
                {pipelinePreviews.map((item) => (
                  <button
                    key={item.step}
                    type="button"
                    className="pipeline-preview-step"
                    onClick={() => openPipeline(item.step)}
                  >
                    <span>{item.tag}</span>
                    <strong>{item.title}</strong>
                    <small>{item.summary}</small>
                  </button>
                ))}
              </div>
            ) : (
              <Suspense
                fallback={
                  <p className="muted-note">
                    Loading live pipeline engine…
                  </p>
                }
              >
                <PipelineDemo
                  bundle={demo}
                  initialStep={pipelineStage}
                  key={pipelineStage}
                />
              </Suspense>
            )}
          </div>
        </div>
      </section>

      <section
        className="shell section home-capabilities"
        aria-labelledby="capabilities-heading"
      >
        <div className="section-head">
          <div>
            <p className="eyebrow">
              <span className="pixel" aria-hidden="true" />
              Platform Architecture
            </p>
            <h2 id="capabilities-heading">
              One deterministic evaluator from local trace to CI
            </h2>
          </div>
          <Link className="text-link" to="/docs">
            Developer Portal <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        <div className="arch-grid">
          <ul className="arch-list">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <li key={cap.title}>
                  <Link className="arch-row" to={cap.to}>
                    <span className="arch-icon" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <div>
                      <span className="arch-row-meta">{cap.meta}</span>
                      <h3>{cap.title}</h3>
                      <p>{cap.body}</p>
                    </div>
                    <span className="arch-row-cta">
                      {cap.cta} <ArrowRight size={14} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <aside className="arch-aside" aria-label="Quick start commands">
            <div>
              <p className="eyebrow">
                <span className="pixel" aria-hidden="true" />
                Zero-Lock-In Quickstart
              </p>
              <h3>Run offline in under a minute</h3>
              <p>
                Traces stay on your machine. Choose the published npm release or
                the local <code>0.4.0-rc.4</code> checkout.
              </p>
            </div>
            <div className="qs-tabs" role="group" aria-label="Quickstart environment">
              {quickstartSnippets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={qsTab === item.id}
                  className="qs-tab"
                  onClick={() => setQsTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div>
              <CopyCode
                code={activeSnippet.code}
                label={activeSnippet.caption}
              />
              <p className="qs-note">{activeSnippet.note}</p>
            </div>
            <div className="actions">
              <Link className="text-link" to="/toolkit">
                All SDKs &amp; CI examples{" "}
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
              <Link className="text-link" to="/docs">
                Compatibility matrix{" "}
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </aside>
        </div>
      </section>

      <section className="shell section home-collection">
        <div className="section-head">
          <div>
            <p className="eyebrow">
              <span className="pixel" aria-hidden="true" />
              Curated Specimens
            </p>
            <h2>Cases from the Museum</h2>
          </div>
          <Link className="text-link" to="/museum">
            Browse all exhibits <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="cards">
          {featured.map(({ exhibit }) => (
            <ExhibitCard key={exhibit.id} exhibit={exhibit} />
          ))}
        </div>
        <div className="home-catalog-links">
          <Link className="text-link" to="/packs">
            Download Glitch Packs <ArrowRight size={15} aria-hidden="true" />
          </Link>
          <Link className="text-link" to="/spec">
            Read GlitchSpec 1.0.0 <ArrowRight size={15} aria-hidden="true" />
          </Link>
          <Link className="text-link" to="/docs">
            Compatibility matrix &amp; docs{" "}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section className="shell section contribution">
        <div>
          <h2>Contribute an exhibit or trace adapter</h2>
          <p>
            Pair an anonymized failure with corrected evidence and a reusable
            GlitchSpec check others can verify offline.
          </p>
        </div>
        <Link to="/contribute" className="button subtle">
          Contribution guide <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </section>
      <details
        className="shell museum-artwork"
        onToggle={(event) => setArtifactOpen(event.currentTarget.open)}
      >
        <summary>Museum artwork</summary>
        {artifactOpen && (
          <Suspense fallback={null}>
            <Artifact />
          </Suspense>
        )}
      </details>
    </>
  );
}
