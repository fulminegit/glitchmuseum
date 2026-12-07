import { createRegistry, listTraceAdapters } from "glitchmuseum-core";
import { useState } from "react";
import { Link } from "react-router-dom";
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
    title: "Sentinel & Failure-to-Test 2.0",
    words: "sentinel watcher anomalies safety synthesize regression",
    path: "/sentinel",
  },
  {
    title: "Quick start and installation",
    words: "npm cli github actions ci demo init",
    path: "/toolkit",
  },
  {
    title: "Run a regression check",
    words: "lab verify fixture observed",
    path: "/lab",
  },
  {
    title: "Import and redact a local trace",
    words: "studio claude code codex JSONL privacy",
    path: "/studio",
  },
  {
    title: "Compare two recordings",
    words: "agent diff contract comparison",
    path: "/studio/compare",
  },
  {
    title: "GlitchSpec and JSON Schema",
    words: "spec assertion type reference",
    path: "/spec",
  },
  {
    title: "Curated fixture registry",
    words: "museum pack showcase license",
    path: "/registry",
  },
  {
    title: "MCP fault scenarios",
    words: "MCP local chaos fixture",
    path: "/lab/chaos",
  },
  {
    title: "Benchmark the evaluator",
    words: "timings repeat deterministic local benchmark",
    path: "/lab/benchmark",
  },
  {
    title: "Session history",
    words: "dashboard check results export",
    path: "/activity",
  },
  {
    title: "Contribute an exhibit",
    words: "guide contract tests license",
    path: "/contribute",
  },
];
const developerDocs = [
  ["Sentinel & Failure-to-Test", "SENTINEL.md"],
  ["GlitchGuard Pre-Merge Baseline", "GLITCHGUARD.md"],
  ["GlitchPacks 2.0 Specification", "GLITCHPACKS.md"],
  ["Security & Privacy Threat Model", "THREAT-MODEL.md"],
  ["Trace Importer Compatibility Matrix", "COMPATIBILITY-MATRIX.md"],
  ["Plugin & Adapter Extension Guide", "PLUGIN-ADAPTERS.md"],
  ["Sandbox Security & Safety Boundaries", "SANDBOX-SECURITY.md"],
  ["GitHub Action", "GITHUB-ACTION.md"],
  ["Architecture", "ARCHITECTURE.md"],
  ["Privacy and reporting", "../SECURITY.md"],
] as const;

export function Portal() {
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLowerCase();
  const matches = topics.filter((topic) =>
    (topic.title + " " + topic.words).toLowerCase().includes(normalized),
  );
  return (
    <section className="shell inner-page">
      <h1>Developer documentation</h1>
      <p className="page-intro">
        Install GlitchMuseum, examine recorded evidence, and run regression
        contracts in CI.
      </p>
      <div className="builder-grid">
        <label>
          Search documentation
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={100}
          />
        </label>
      </div>
      <ul className="contribute-steps">
        {matches.map((topic) => (
          <li key={topic.path}>
            <Link className="text-link" to={topic.path}>
              {topic.title}
            </Link>
          </li>
        ))}
      </ul>
      {matches.length === 0 && (
        <p role="status">No topics match your search.</p>
      )}
      <section className="detail-section" aria-label="Trace compatibility matrix">
        <h2>Trace Importer Compatibility Matrix</h2>
        <p>
          Verified offline trace adapters bundled in <code>glitchmuseum-core</code>.
          All adapters apply a strict structural allowlist.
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
                    <span className="pill">{adapter.supportLevel}</span>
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
      {repositoryUrl && (
        <section className="detail-section">
          <h2>Repository guides</h2>
          <ul className="contribute-steps">
            {developerDocs.map(([name, file]) => (
              <li key={name}>
                <a
                  className="text-link"
                  href={new URL(file, repositoryUrl + "/blob/main/docs/").href}
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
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
      <h1>Fixture registry</h1>
      <p className="page-intro">
        Browse versioned contracts, paired evidence, and packs checked into the
        project.
      </p>
      <div className="builder-grid">
        <label>
          Search fixtures and packs
          <input
            value={query}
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
      <ul className="registry">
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
      </button>{" "}
      <Link className="text-link" to="/contribute">
        Contribute a fixture
      </Link>
    </section>
  );
}

export function Activity() {
  const runs = useRuns();
  const passed = runs.filter((run) => run.status === "pass").length;
  return (
    <section className="shell inner-page">
      <h1>Session history</h1>
      <p className="page-intro">
        Results from the last 50 Lab runs in this tab. The list resets when you
        reload. Fixture contents and exhibit IDs are excluded.
      </p>
      <p role="status">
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
