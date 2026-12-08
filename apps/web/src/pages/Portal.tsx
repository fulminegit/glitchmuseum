import { createRegistry, listTraceAdapters } from "glitchmuseum-core";
import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { CopyCode } from "../components/CopyCode";
import {
  bundles,
  exhibitRoute,
  packDownload,
  packs,
  provenance,
  repositoryUrl,
} from "../lib/catalog";
import { downloadJson } from "../lib/download";
import { clearRuns, useRuns } from "../lib/runHistory";

const topics = [
  {
    title: "Sentinel & Failure-to-Test 3.1",
    tag: "Core Workflow",
    summary:
      "Ingest local traces in memory, cluster anomalies, run post-hoc Action Safety, and synthesize mutation-tested contracts.",
    words: "sentinel watcher anomalies safety synthesize regression glitchguard",
    path: "/sentinel",
  },
  {
    title: "Quick start and installation",
    tag: "Setup",
    summary:
      "Install the pinned CLI, TypeScript SDK, Python bridge, MCP server, VS Code extension, or GitHub Action.",
    words: "npm cli github actions ci demo init python mcp vscode",
    path: "/toolkit",
  },
  {
    title: "Run a regression check",
    tag: "Verification",
    summary:
      "Run failing and corrected fixtures side by side in the Failure-to-Fix Lab using the shared evaluator.",
    words: "lab verify fixture observed assertions",
    path: "/lab",
  },
  {
    title: "Import and redact a local trace",
    tag: "Authoring",
    summary:
      "Import Claude Code, Codex, Gemini CLI, or OTLP logs through strict structural allowlists and author rules.",
    words: "studio claude code codex JSONL privacy redaction builder",
    path: "/studio",
  },
  {
    title: "Compare two recordings",
    tag: "Diff",
    summary:
      "Inspect event-level changes, error deltas, contract transitions, and honest N/A latency/token reporting.",
    words: "agent diff contract comparison",
    path: "/studio/compare",
  },
  {
    title: "GlitchSpec and JSON Schema",
    tag: "Specification",
    summary:
      "Understand GlitchSpec 1.0.0 bundles, typed assertion operators, and canonical SHA-256 fingerprints.",
    words: "spec assertion type reference schema fingerprint",
    path: "/spec",
  },
  {
    title: "Curated fixture registry",
    tag: "Catalog",
    summary:
      "Browse and download all 15 versioned exhibit bundles, 6 Glitch Packs, and the full registry manifest.",
    words: "museum pack showcase license registry",
    path: "/registry",
  },
  {
    title: "MCP fault scenarios",
    tag: "Testing",
    summary:
      "Run 20 seeded synthetic MCP faults against 20 clean controls and measure deterministic F1 detection.",
    words: "MCP local chaos fixture faults",
    path: "/lab/chaos",
  },
  {
    title: "Benchmark the evaluator",
    tag: "Evaluation",
    summary:
      "Measure local timings across all 15 exhibits and inspect the 116-case internal evaluation corpus.",
    words: "timings repeat deterministic local benchmark corpus wilson",
    path: "/lab/benchmark",
  },
  {
    title: "Session history",
    tag: "Diagnostics",
    summary:
      "Review pass/fail counts from recent in-tab Lab runs without storing fixture payloads.",
    words: "dashboard check results export activity",
    path: "/activity",
  },
  {
    title: "Contribute an exhibit",
    tag: "Open Source",
    summary:
      "Pair an anonymized failure with corrected evidence, provenance metadata, and deterministic checks.",
    words: "guide contract tests license pr",
    path: "/contribute",
  },
];

const quickstartIntegrations = [
  {
    id: "npm-v030",
    label: "CLI v0.3.0 (npm)",
    caption: "Published stable npm release (Node.js 24+)",
    note: "Available on public npm today. Exits 0 on pass, 1 on regression, and 2 on invalid input or operational error.",
    code: `npm init -y\nnpm install --save-dev --save-exact glitchmuseum@0.3.0\nnpx --no-install glitchmuseum verify GM-001 --fixture corrected\nnpx --no-install glitchmuseum verify GM-001 --fixture failing`,
  },
  {
    id: "local-rc",
    label: "Local v0.4.0-rc.4",
    caption: "Local repository checkout (not yet published to npm/PyPI)",
    note: "Runs Sentinel 2.1, Failure-to-Test 3.1, GlitchGuard, Doctor, Chaos Suite, and the 116-case internal corpus.",
    code: `npm ci && npm run build\nnpm run cli -- demo\nnpm run cli -- doctor\nnpm run cli -- sentinel scan ./examples/traces/claude-code.jsonl --json\nnpm run cli -- benchmark --corpus`,
  },
  {
    id: "ts",
    label: "TypeScript",
    caption: "Strict TypeScript core API (browser & Node parity)",
    note: "Identical canonical hashing and assertion semantics across browser and server without network calls.",
    code: `npm install --save-exact glitchmuseum-core@0.3.0 glitchmuseum-spec@0.3.0\n\nimport { reportJson, runAssertions } from "glitchmuseum-core";\nconst report = runAssertions(bundle, observedFixture);\nprocess.stdout.write(reportJson(report));`,
  },
  {
    id: "python",
    label: "Python",
    caption: "Python wrapper (requires Node CLI in PATH)",
    note: "PyPI currently hosts v0.3.0. Local v0.4.0-rc.4 checkout exposes 13 bridge operations including Sentinel & Guard.",
    code: `# Published stable package (v0.3.0)\npython -m pip install glitchmuseum==0.3.0\n\n# Local v0.4.0-rc.4 editable install\npython -m pip install -e sdk/python`,
  },
  {
    id: "mcp",
    label: "MCP Server",
    caption: "Local stdio MCP server for AI coding agents",
    note: "Connect from Claude Code, Cursor, Codex, or any MCP client over local stdio without cloud keys.",
    code: `# Published stdio server (v0.3.0)\nnpx --yes glitchmuseum-mcp@0.3.0\n\n# Local v0.4.0-rc.4 checkout\nnpm run build && node packages/mcp-server/dist/index.js`,
  },
  {
    id: "vscode",
    label: "VS Code",
    caption: "VS Code & Open VSX extension (offline VSIX available)",
    note: "Inspect exhibits, validate bundles, and run GlitchGuard from the editor sidebar.",
    code: `# Install from Visual Studio Marketplace or Open VSX (v0.3.0)\ncode --install-extension glitchmuseum.glitchmuseum-vscode\n\n# Or install a local VSIX offline\ncode --install-extension ./glitchmuseum-vscode-0.4.0.vsix`,
  },
  {
    id: "ci",
    label: "GitHub Actions",
    caption: "Trusted Two-Ref CI baseline gate (least privilege)",
    note: "Protects .glitchmuseum/guard.json by verifying baseline integrity against the protected target ref.",
    code: `permissions:\n  contents: read\nsteps:\n  - uses: actions/checkout@v4\n  - run: npm ci && npm run build\n  - run: npm run cli -- guard verify-baseline --base origin/main\n  - run: npm run cli -- guard check ./observed.json --json`,
  },
] as const;

const troubleshootingItems = [
  {
    q: "Why does `npx glitchmuseum doctor` or `sentinel` not exist on npm yet?",
    a: "Public npm, PyPI, and VS Code Marketplace currently serve the stable v0.3.0 release. Sentinel 2.1, Failure-to-Test 3.1, GlitchGuard, and Doctor belong to the local v0.4.0-rc.4 release candidate—use `npm run cli -- <command>` from a local checkout until v0.4.0 is published.",
  },
  {
    q: "What do CLI exit codes 0, 1, and 2 mean in CI pipelines?",
    a: "Exit 0 means all contract assertions passed. Exit 1 signals a detected regression or failing baseline transition. Exit 2 signals invalid JSON/schema input, path-boundary rejection, corrupted config, or an operational error—never conflated with a passing run.",
  },
  {
    q: "Why does the web Sentinel page not scan my local filesystem automatically?",
    a: "GlitchMuseum’s web app runs under a strict Content Security Policy (`connect-src 'none'`) and stays strictly in browser memory on files you explicitly pick. For opt-in local folder watching with symlink/junction protection, run the CLI Sentinel watcher locally.",
  },
  {
    q: "Why do synthesized bundles show `authenticityStatus: unverified-self-declared`?",
    a: "SHA-256 content hashes detect accidental drift or file tampering relative to a pinned digest, but they are not cryptographic publisher signatures. GlitchMuseum intentionally refuses to promote self-declared provenance flags into independent cryptographic authenticity.",
  },
] as const;

const developerDocs = [
  ["Sentinel & Failure-to-Test 3.1", "SENTINEL.md"],
  ["GlitchGuard Pre-Merge Baseline", "GLITCHGUARD.md"],
  ["GlitchPacks 2.0 Specification", "GLITCHPACKS.md"],
  ["Security & Privacy Threat Model", "THREAT-MODEL.md"],
  ["Trace Importer Compatibility Matrix", "COMPATIBILITY-MATRIX.md"],
  ["External Evaluation Guide", "EXTERNAL-EVALUATION-GUIDE.md"],
  ["Plugin & Adapter Extension Guide", "PLUGIN-ADAPTERS.md"],
  ["Sandbox Security & Safety Boundaries", "SANDBOX-SECURITY.md"],
  ["Migration Guide (v0.3 → v0.4)", "MIGRATE-0.4.md"],
  ["GitHub Action", "GITHUB-ACTION.md"],
  ["Architecture", "ARCHITECTURE.md"],
  ["Privacy and reporting", "../SECURITY.md"],
] as const;

function supportPillClass(level: string) {
  if (level === "verified-documented") return "pill pill-pass";
  if (level === "verified-local") return "pill pill-info";
  return "pill pill-warn";
}

function jumpTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

export function Portal() {
  const [query, setQuery] = useState("");
  const [qsId, setQsId] =
    useState<(typeof quickstartIntegrations)[number]["id"]>("npm-v030");
  const normalized = query.trim().toLowerCase();
  const matches = topics.filter((topic) =>
    (topic.title + " " + topic.tag + " " + topic.summary + " " + topic.words)
      .toLowerCase()
      .includes(normalized),
  );
  const activeQs =
    quickstartIntegrations.find((item) => item.id === qsId) ??
    quickstartIntegrations[0];

  return (
    <section className="shell inner-page">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        Developer Portal · Offline Documentation
      </p>
      <h1>Developer documentation</h1>
      <p className="page-intro">
        Install GlitchMuseum, examine recorded agent evidence, check trace
        adapter compatibility, and run deterministic regression contracts in CI.
      </p>

      <div className="docs-layout">
        <aside className="docs-sidebar" aria-label="Documentation sections">
          <div className="docs-nav-group">
            <p>On this page</p>
            <ul>
              <li>
                <a
                  href="#/docs"
                  onClick={(e) => {
                    e.preventDefault();
                    jumpTo("docs-guides");
                  }}
                >
                  Workflow guides
                </a>
              </li>
              <li>
                <a
                  href="#/docs"
                  onClick={(e) => {
                    e.preventDefault();
                    jumpTo("docs-quickstart");
                  }}
                >
                  Quickstart &amp; SDKs
                </a>
              </li>
              <li>
                <a
                  href="#/docs"
                  onClick={(e) => {
                    e.preventDefault();
                    jumpTo("docs-matrix");
                  }}
                >
                  Trace compatibility
                </a>
              </li>
              <li>
                <a
                  href="#/docs"
                  onClick={(e) => {
                    e.preventDefault();
                    jumpTo("docs-troubleshooting");
                  }}
                >
                  Troubleshooting
                </a>
              </li>
              {repositoryUrl && (
                <li>
                  <a
                    href="#/docs"
                    onClick={(e) => {
                      e.preventDefault();
                      jumpTo("docs-repo");
                    }}
                  >
                    Repository guides
                  </a>
                </li>
              )}
            </ul>
          </div>
          <div className="docs-nav-group">
            <p>Core tools</p>
            <ul>
              <li>
                <Link to="/sentinel">Sentinel Workspace</Link>
              </li>
              <li>
                <Link to="/studio">Agent Studio</Link>
              </li>
              <li>
                <Link to="/studio/compare">Agent Diff 2.0</Link>
              </li>
              <li>
                <Link to="/lab/benchmark">Benchmark Lab</Link>
              </li>
            </ul>
          </div>
          <div className="docs-nav-group">
            <p>Artifacts</p>
            <ul>
              <li>
                <Link to="/spec">GlitchSpec 1.0.0</Link>
              </li>
              <li>
                <Link to="/packs">Glitch Packs</Link>
              </li>
              <li>
                <Link to="/registry">Fixture Registry</Link>
              </li>
            </ul>
          </div>
        </aside>

        <div className="docs-main">
          <section id="docs-guides" aria-label="Interactive workflow guides">
            <label className="search-field">
              <Search size={17} aria-hidden="true" />
              <input
                aria-label="Search documentation"
                type="search"
                placeholder="Search documentation (e.g. sentinel, registry, schema, CI)…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={100}
              />
            </label>

            {matches.length > 0 ? (
              <ul className="docs-guide-grid">
                {matches.map((topic) => (
                  <li key={topic.path}>
                    <Link className="docs-guide-card" to={topic.path}>
                      <span className="guide-tag">{topic.tag}</span>
                      <strong>
                        {topic.title}
                        <ArrowRight size={14} aria-hidden="true" />
                      </strong>
                      <small>{topic.summary}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-panel" role="status">
                No topics match your search.
              </p>
            )}
          </section>

          <section
            id="docs-quickstart"
            className="detail-section"
            aria-label="Quickstart and integrations"
          >
            <h2>Quickstart &amp; Integrations</h2>
            <p>
              Pick your runtime environment. Commands distinguish the published{" "}
              <code>v0.3.0</code> registry packages from the local{" "}
              <code>v0.4.0-rc.4</code> release candidate checkout.
            </p>
            <div
              className="qs-tabs"
              role="tablist"
              aria-label="Integration runtime"
              style={{ marginTop: "0.9rem" }}
            >
              {quickstartIntegrations.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={qsId === item.id}
                  className="qs-tab"
                  onClick={() => setQsId(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div role="tabpanel" style={{ marginTop: "0.85rem" }}>
              <CopyCode code={activeQs.code} label={activeQs.caption} />
              <p className="qs-note" style={{ marginTop: "0.5rem" }}>
                {activeQs.note}
              </p>
            </div>
          </section>

          <section
            id="docs-matrix"
            className="detail-section"
            aria-label="Trace compatibility matrix"
          >
            <h2>Trace Importer Compatibility Matrix</h2>
            <p>
              Verified offline trace adapters bundled in{" "}
              <code>glitchmuseum-core</code>. Every adapter applies a strict
              structural allowlist before retaining events.
            </p>
            <div className="table-scroll">
              <table className="workbench-table">
                <caption>Supported trace formats and provenance levels</caption>
                <thead>
                  <tr>
                    <th scope="col">Adapter ID</th>
                    <th scope="col">Format</th>
                    <th scope="col">Support level</th>
                    <th scope="col">Version</th>
                  </tr>
                </thead>
                <tbody>
                  {listTraceAdapters().map((adapter) => (
                    <tr key={adapter.id}>
                      <th scope="row">{adapter.id}</th>
                      <td>{adapter.name}</td>
                      <td>
                        <span className={supportPillClass(adapter.supportLevel)}>
                          {adapter.supportLevel}
                        </span>
                      </td>
                      <td>
                        <code>{adapter.formatVersion}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section
            id="docs-troubleshooting"
            className="detail-section"
            aria-label="Troubleshooting and boundaries"
          >
            <h2>Troubleshooting &amp; Security Boundaries</h2>
            <div className="troubleshoot-list">
              {troubleshootingItems.map((item) => (
                <details key={item.q}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </section>

          {repositoryUrl && (
            <section id="docs-repo" className="detail-section">
              <h2>Repository guides</h2>
              <p>
                In-depth markdown specifications and security docs maintained in
                the repository.
              </p>
              <ul className="docs-guide-grid">
                {developerDocs.map(([name, file]) => (
                  <li key={name}>
                    <a
                      className="docs-guide-card"
                      href={new URL(file, repositoryUrl + "/blob/main/docs/").href}
                    >
                      <span className="guide-tag">Markdown</span>
                      <strong>
                        {name}
                        <ArrowRight size={14} aria-hidden="true" />
                      </strong>
                      <small>{file}</small>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}

export function Registry() {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const matches = (label: string) =>
    label.toLowerCase().includes(query.trim().toLowerCase());
  return (
    <section className="shell inner-page">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        Versioned Catalog · Offline Exports
      </p>
      <h1>Fixture registry</h1>
      <p className="page-intro">
        Browse versioned contracts, paired evidence, and portable Glitch Packs
        checked into the repository.
      </p>
      <div className="builder-grid">
        <label>
          Search fixtures and packs
          <input
            value={query}
            placeholder="GM-001, completion, MCP…"
            onChange={(event) => setQuery(event.target.value)}
            maxLength={100}
          />
        </label>
        <label>
          Artifact type
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="all">All artifacts</option>
            <option value="bundle">Contract bundles</option>
            <option value="pack">Glitch Packs</option>
          </select>
        </label>
      </div>
      <ul className="registry" style={{ marginTop: "1rem" }}>
        {kind !== "pack" &&
          bundles
            .filter(({ exhibit }) =>
              matches(
                exhibit.id + " " + exhibit.title + " " + exhibit.tags.join(" "),
              ),
            )
            .map((bundle) => (
              <li key={bundle.exhibit.id}>
                <div>
                  <Link className="text-link" to={exhibitRoute(bundle.exhibit)}>
                    {bundle.exhibit.id} · {bundle.exhibit.title}
                  </Link>
                  <p>
                    Revision {bundle.exhibit.revision} ·{" "}
                    {provenance[bundle.exhibit.sourceType]} ·{" "}
                    {bundle.exhibit.sourceLicense ?? "See exhibit credits"}
                  </p>
                </div>
                <button
                  type="button"
                  className="button subtle"
                  onClick={() =>
                    downloadJson(bundle.exhibit.id + ".json", bundle)
                  }
                >
                  Download bundle
                </button>
              </li>
            ))}
        {kind !== "bundle" &&
          packs
            .filter((pack) => matches(pack.id + " " + pack.title))
            .map((pack) => (
              <li key={pack.id}>
                <div>
                  <Link className="text-link" to="/packs">
                    {pack.title}
                  </Link>
                  <p>
                    Pack {pack.version} · {pack.exhibits.length} exhibits
                  </p>
                </div>
                <button
                  type="button"
                  className="button subtle"
                  onClick={() =>
                    downloadJson(pack.id + ".json", packDownload(pack))
                  }
                >
                  Download pack
                </button>
              </li>
            ))}
      </ul>
      <div className="actions" style={{ marginTop: "1rem" }}>
        <button
          className="button subtle"
          onClick={() =>
            downloadJson(
              "glitchmuseum-registry.json",
              createRegistry(bundles, packs),
            )
          }
        >
          Download registry manifest
        </button>
        <Link className="text-link" to="/contribute">
          Contribute a fixture
        </Link>
      </div>
    </section>
  );
}

export function Activity() {
  const runs = useRuns();
  const passed = runs.filter((run) => run.status === "pass").length;
  return (
    <section className="shell inner-page">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        In-Tab Telemetry · Zero Payload Retention
      </p>
      <h1>Session history</h1>
      <p className="page-intro">
        Results from the last 50 Lab runs in this tab. The list resets when you
        reload. Fixture contents and exhibit IDs are excluded.
      </p>
      <p className="sentinel-notice" role="status">
        {runs.length} runs · {passed} passed · {runs.length - passed} failed
      </p>
      {runs.length > 0 ? (
        <>
          <ol className="contribute-steps">
            {[...runs].reverse().map((run, index) => (
              <li key={index}>
                {run.fixture} · {run.status.toUpperCase()} · {run.counts.passed}
                /{run.counts.total} checks
              </li>
            ))}
          </ol>
          <div className="actions">
            <button
              type="button"
              className="button subtle"
              onClick={() => downloadJson("glitchmuseum-session.json", runs)}
            >
              Download session counts
            </button>
            <button type="button" className="button subtle" onClick={clearRuns}>
              Clear session
            </button>
          </div>
        </>
      ) : (
        <Link className="text-link" to="/lab">
          Run a check in the Lab
        </Link>
      )}
    </section>
  );
}
