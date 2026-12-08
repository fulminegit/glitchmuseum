import { ArrowUpRight, Download } from "lucide-react";
import { ActionGenerator } from "../components/ActionGenerator";
import { CopyCode } from "../components/CopyCode";
import { Link } from "react-router-dom";
import schemaUrl from "../../../../packages/spec/exhibit.schema.json?url";
import {
  bundles,
  exhibitRoute,
  packDownload,
  packs,
  repositoryUrl,
} from "../lib/catalog";
import { downloadJson } from "../lib/download";

export function Packs() {
  return (
    <section className="shell inner-page">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        GlitchPacks 2.0 · Portable Offline Suites
      </p>
      <h1>Glitch Packs</h1>
      <p className="page-intro">
        Reusable collections of paired exhibit contracts with both failing and
        corrected fixtures embedded. Each exported pack is content-addressed
        with SHA-256 digests (integrity hashes, not publisher signatures) and
        runs completely offline.
      </p>
      <div className="pack-grid">
        {packs.map((pack) => {
          const verifyCmd =
            "npx --no-install glitchmuseum pack verify " +
            pack.id +
            " --fixture corrected";
          return (
            <article key={pack.id} className="resource-card">
              <div className="resource-card-head">
                <p className="eyebrow">VERSION {pack.version}</p>
                <span className="pill">
                  {pack.exhibits.length}{" "}
                  {pack.exhibits.length === 1 ? "exhibit" : "exhibits"}
                </span>
              </div>
              <h2>{pack.title}</h2>
              <p>{pack.description}</p>
              <ul className="pack-exhibits">
                {pack.exhibits.map(({ id }) => {
                  const { exhibit } = bundles.find(
                    ({ exhibit }) => exhibit.id === id,
                  )!;
                  return (
                    <li key={id}>
                      <Link className="text-link" to={exhibitRoute(exhibit)}>
                        {id} · {exhibit.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <CopyCode code={verifyCmd} compact />
              <div className="pack-card-foot">
                <span className="pack-meta-note">
                  CC BY 4.0 · SHA-256 content-hashed
                </span>
                <button
                  type="button"
                  className="button subtle"
                  onClick={() =>
                    downloadJson(pack.id + ".json", packDownload(pack))
                  }
                >
                  <Download size={16} aria-hidden="true" /> Download pack
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Spec() {
  return (
    <section className="shell inner-page prose">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        Open Standard · JSON Schema
      </p>
      <h1>GlitchSpec</h1>
      <p className="page-intro">
        An open, versioned JSON format for replay evidence and deterministic
        offline regression checks.
      </p>
      <p>
        A bundle contains an exhibit, a failing fixture, and a corrected
        fixture. The stable exhibit ID identifies the case. A SHA-256
        fingerprint identifies the exact contents of the bundle.
      </p>
      <h2>Version 1.0.0</h2>
      <p>
        Event order is explicit. Provenance and verification status are
        independent fields. Each check selects an operator and typed operands,
        so the runner can evaluate it without executing supplied code.
      </p>
      <h2>Fingerprints</h2>
      <p>
        The digest covers the exhibit and both fixtures, excluding the exhibit’s
        own fingerprint. Object keys are sorted, array order is preserved, and
        canonical JSON is hashed as UTF-8. A digest identifies matching
        contents—it is a content integrity hash, not a cryptographic publisher
        signature.
      </p>
      <div className="actions">
        <a
          className="button primary"
          href={schemaUrl}
          download="exhibit.schema.json"
        >
          <Download size={16} aria-hidden="true" /> Download exhibit schema
        </a>
        {repositoryUrl && (
          <a
            className="text-link resource-link"
            href={repositoryUrl + "/blob/HEAD/docs/GLITCHSPEC.md"}
          >
            Read the full specification <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  );
}

export function Toolkit() {
  return (
    <section className="shell inner-page prose">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        CLI · SDKs · MCP · VS Code · CI
      </p>
      <h1>Developer toolkit</h1>
      <p className="page-intro">
        Run the museum’s tests locally, or verify evidence collected by your own
        project—offline and free of paid LLM APIs.
      </p>

      <div className="notice-banner" role="note">
        <strong>Release channel clarity:</strong> Public npm, PyPI, MCP
        Registry, and VS Code Marketplace currently serve{" "}
        <code>v0.3.0</code>. New <code>v0.4.0-rc.4</code> workflows (Sentinel,
        Failure-to-Test 3.1, GlitchGuard, Doctor, and the 116-case corpus) run
        from a local repository checkout via <code>npm run cli -- …</code> until
        v0.4.0 is published.
      </div>

      <h2>Run a built-in case (published v0.3.0)</h2>
      <p>
        Install the pinned{" "}
        <a href="https://www.npmjs.com/package/glitchmuseum/v/0.3.0">
          CLI from npm
        </a>{" "}
        with Node.js 24 or 26.
      </p>
      <CopyCode
        label="Node CLI v0.3.0"
        language="sh"
        code={[
          "npm install --save-dev --save-exact glitchmuseum@0.3.0",
          "npx --no-install glitchmuseum verify GM-001 --fixture corrected",
          "npx --no-install glitchmuseum verify GM-001 --fixture failing",
        ].join("\n")}
      />

      <h2>Try v0.4.0-rc.4 locally from source</h2>
      <CopyCode
        label="Local checkout v0.4.0-rc.4"
        language="sh"
        code={[
          "npm ci && npm run build",
          "npm run cli -- demo",
          "npm run cli -- doctor",
          "npm run cli -- guard verify-baseline --base origin/main",
        ].join("\n")}
      />

      <p>
        Use the{" "}
        <a href="https://github.com/marketplace/actions/glitchmuseum-regression-check">
          GitHub Marketplace Action
        </a>{" "}
        to run checks in CI.
      </p>
      <ActionGenerator />

      <h2>Verify external evidence</h2>
      <p>
        Download a bundle, capture your own events and state as an observed
        fixture, and compare it with the same contract.
      </p>
      <CopyCode
        label="Verify observed fixture"
        language="sh"
        code="npx --no-install glitchmuseum verify ./GM-001.json --observed ./observed.json"
      />
      <p>
        Exit code 0 indicates pass. Exit code 1 indicates a regression. Exit
        code 2 indicates invalid data or an operational error.
      </p>

      <h2>TypeScript API</h2>
      <CopyCode
        label="Core & Spec packages"
        language="sh"
        code="npm install --save-exact glitchmuseum-core@0.3.0 glitchmuseum-spec@0.3.0"
      />
      <p>
        Import <code>runAssertions</code> from <code>glitchmuseum-core</code>{" "}
        and pass the bundle and your fixture. The report carries the verdict,
        individual check results, and fingerprints for the case and supplied
        evidence.
      </p>
      <p>
        View{" "}
        <a href="https://www.npmjs.com/package/glitchmuseum-core/v/0.3.0">
          Core
        </a>{" "}
        and{" "}
        <a href="https://www.npmjs.com/package/glitchmuseum-spec/v/0.3.0">
          Spec
        </a>{" "}
        on npm.
      </p>

      <h2>Other integrations</h2>
      <ul>
        <li>
          <a href="https://pypi.org/project/glitchmuseum/0.3.0/">
            Python SDK on PyPI
          </a>
          . Use Python 3.10 or later and install the Node CLI above.
          <CopyCode
            code="python -m pip install glitchmuseum==0.3.0"
            compact
          />
        </li>
        <li>
          <a href="https://registry.modelcontextprotocol.io/v0.1/servers/io.github.fulminegit%2Fglitchmuseum/versions/0.3.0">
            MCP Registry listing
          </a>{" "}
          and{" "}
          <a href="https://www.npmjs.com/package/glitchmuseum-mcp/v/0.3.0">
            MCP server on npm
          </a>
          . Start the server over local stdio.
          <CopyCode code="npx --yes glitchmuseum-mcp@0.3.0" compact />
        </li>
        <li>
          <a href="https://marketplace.visualstudio.com/items?itemName=glitchmuseum.glitchmuseum-vscode">
            GlitchMuseum on Visual Studio Marketplace
          </a>{" "}
          or{" "}
          <a href="https://open-vsx.org/extension/glitchmuseum/glitchmuseum-vscode/0.3.0">
            Open VSX
          </a>
          . For offline installation in VS Code 1.100 or later,{" "}
          <a href="https://github.com/fulminegit/glitchmuseum/releases/download/v0.3.0/glitchmuseum-vscode-0.3.0.vsix">
            download the release VSIX
          </a>{" "}
          and choose <strong>Extensions: Install from VSIX</strong>.
        </li>
      </ul>
      <div className="actions">
        <Link className="button subtle" to="/packs">
          Browse Glitch Packs
        </Link>
        <Link className="button subtle" to="/docs">
          Developer Portal
        </Link>
        {repositoryUrl && (
          <a className="text-link" href={repositoryUrl + "/tree/HEAD/examples"}>
            Integration examples <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  );
}

export function Contribute() {
  return (
    <section className="shell inner-page prose">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        Open Source · Apache-2.0 &amp; CC BY 4.0
      </p>
      <h1>Contribute an exhibit</h1>
      <p className="page-intro">
        Add a clear failure pattern with anonymized evidence and a deterministic
        check the community can verify offline.
      </p>
      <div className="actions">
        <Link className="button primary" to="/builder">
          Create an exhibit in the visual builder
        </Link>
        {repositoryUrl && (
          <a
            className="button subtle"
            href={
              repositoryUrl +
              "/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good+first+issue%22"
            }
          >
            Browse good first issues
          </a>
        )}
      </div>
      <ol className="contribute-steps" style={{ marginTop: "1.25rem" }}>
        <li>
          Pick a category and describe a behavior that an observable assertion
          can detect.
        </li>
        <li>
          Start with the custom exhibit example. Add failing and corrected
          fixtures and label their provenance.
        </li>
        <li>Remove sensitive data and run the catalog validation and tests.</li>
        <li>
          Open a pull request with the evidence, its license, and the
          limitations of your fixture.
        </li>
      </ol>
      <p>
        Maintainers review cases for provenance, clarity, privacy, and
        deterministic results.
      </p>
      {repositoryUrl && (
        <a
          className="button subtle"
          href={repositoryUrl + "/blob/HEAD/CONTRIBUTING.md"}
        >
          Read the contribution guide <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      )}
    </section>
  );
}
