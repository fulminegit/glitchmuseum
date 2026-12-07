import { lazy, Suspense, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  GitCompare,
  Github,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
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
const featuredIds = new Set(["GM-001", "GM-005", "GM-010"]);
const featured = bundles.filter(({ exhibit }) => featuredIds.has(exhibit.id));

const pillars = [
  {
    icon: ShieldCheck,
    eyebrow: "Flagship · Opt-in",
    title: "Sentinel & Action Safety",
    body: "Watch local trace directories, deduplicate by SHA-256 hash, flag deterministic anomalies and post-hoc risky actions without paid APIs.",
    to: "/sentinel",
    cta: "Open Sentinel",
  },
  {
    icon: Sparkles,
    eyebrow: "Failure-to-Test 2.0",
    title: "Synthesize FAIL → PASS checks",
    body: "Convert a single broken agent trace into a fingerprinted GlitchSpec 1.0.0 contract with verified failing and corrected proofs.",
    to: "/studio",
    cta: "Open Studio",
  },
  {
    icon: GitCompare,
    eyebrow: "Agent Diff 2.0",
    title: "Evidence-first trace diff",
    body: "Compare tool calls, error deltas, assertion transitions, latency, and token metrics side by side—with honest N/A for missing evidence.",
    to: "/studio/compare",
    cta: "Compare traces",
  },
  {
    icon: Zap,
    eyebrow: "MCP Chaos Lab 2.0",
    title: "20 seeded fault scenarios",
    body: "Test timeouts, malformed JSON, retry storms, and authorization errors against independent clean controls with F1 scoring.",
    to: "/lab/chaos",
    cta: "Launch Chaos Lab",
  },
] as const;

export function Home() {
  const [artifactOpen, setArtifactOpen] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);

  return (
    <>
      <section className="hero shell">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="pixel" aria-hidden="true" />
            Open Source · Local-First · Zero Paid APIs
          </p>
          <h1>Turn AI agent failures into reproducible regression tests.</h1>
          <p className="hero-lede">
            Capture tool calls, detect deterministic anomalies and safety risks,
            synthesize versioned GlitchSpec contracts, and verify fixes offline
            in your browser, terminal, MCP server, VS Code, or CI.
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
              <ShieldCheck size={16} aria-hidden="true" /> Launch Sentinel
            </Link>
            {repositoryUrl && (
              <a className="button subtle" href={repositoryUrl}>
                <Github size={17} aria-hidden="true" /> View source
              </a>
            )}
          </div>
          <div className="hero-meta-strip">
            <span>12+ trace formats</span>
            <span>SHA-256 fingerprinted</span>
            <span>Apache-2.0 &amp; CC BY 4.0</span>
          </div>
        </div>

        <section className="hero-demo" aria-labelledby="home-demo">
          <div className="hero-demo-heading">
            <div>
              <p>{demo.exhibit.id} · Synthetic fixture</p>
              <h2 id="home-demo" tabIndex={-1}>
                {demo.exhibit.title}
              </h2>
            </div>
            <Link className="text-link" to={exhibitRoute(demo.exhibit)}>
              View timeline <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <p className="hero-demo-instruction">
            An agent claims tests passed. Run both fixtures to see what the
            evidence supports.
          </p>
          <Lab bundle={demo} />
        </section>
      </section>

      <section className="shell section home-pillars" aria-label="Core capabilities">
        <div className="section-head">
          <div>
            <p className="eyebrow">
              <span className="pixel" aria-hidden="true" />
              Reliability Platform
            </p>
            <h2>Built for every step from failure to CI</h2>
          </div>
        </div>
        <div className="pillar-grid">
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <article className="pillar-card" key={pillar.title}>
                <div className="pillar-head">
                  <Icon size={18} aria-hidden="true" />
                  <span>{pillar.eyebrow}</span>
                </div>
                <h3>{pillar.title}</h3>
                <p>{pillar.body}</p>
                <Link className="text-link" to={pillar.to}>
                  {pillar.cta} <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      <section className="shell section home-workflow">
        <div className="section-head">
          <div>
            <h2>Bring your own evidence</h2>
            <p>
              Traces stay on your machine. One shared strict TypeScript
              evaluator runs offline across browser, CLI, MCP, Python, and VS
              Code.
            </p>
          </div>
        </div>
        <div className="hero-install">
          <code>npx glitchmuseum demo &amp;&amp; npx glitchmuseum doctor</code>
          <Link to="/toolkit">
            Quick start &amp; SDKs <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
        <details
          className="pipeline-disclosure"
          onToggle={(event) => setPipelineOpen(event.currentTarget.open)}
        >
          <summary>
            Walk through the live Failure → Sentinel → Contract → GlitchGuard
            pipeline
          </summary>
          {pipelineOpen && (
            <Suspense fallback={<p role="status">Loading pipeline…</p>}>
              <PipelineDemo bundle={demo} />
            </Suspense>
          )}
        </details>
        <ol className="workflow-list">
          <li>
            <Link to="/sentinel">
              <strong>Detect anomalies with Sentinel</strong>
              <span>
                Import traces from Claude Code, Codex, Gemini CLI, MCP, OTLP,
                LangGraph, EvalView, or AgentClash and synthesize FAIL → PASS
                checks.
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link to="/studio">
              <strong>Review redactions in Studio</strong>
              <span>
                Inspect structural allowlists, edit timelines, and customize
                GlitchSpec assertions.
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link to="/lab">
              <strong>Verify locally and in CI</strong>
              <span>
                Run the exact same fingerprinted bundle in the Lab, CLI, Python
                SDK, or GitHub Actions with exit codes 0/1/2.
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </li>
        </ol>
      </section>

      <section className="shell section home-collection">
        <div className="section-head">
          <h2>Cases from the Museum</h2>
          <Link className="text-link" to="/museum">
            Browse all exhibits <ArrowRight size={17} aria-hidden="true" />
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
            Read the JSON specification{" "}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
          <Link className="text-link" to="/docs">
            Compatibility matrix &amp; docs{" "}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section className="shell section contribution">
        <div>
          <h2>Contribute an exhibit or adapter</h2>
          <p>
            Pair an anonymized failure with corrected evidence and a reusable
            check others can run offline.
          </p>
        </div>
        <Link to="/contribute" className="button subtle">
          Contribution guide <ArrowRight size={18} aria-hidden="true" />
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
