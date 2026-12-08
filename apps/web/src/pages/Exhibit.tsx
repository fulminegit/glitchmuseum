import {
  ArrowLeft,
  ArrowUpRight,
  Download,
  Fingerprint,
  GitPullRequest,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { CopyCode } from "../components/CopyCode";
import { ExhibitCard } from "../components/ExhibitCard";
import { Lab } from "../components/Lab";
import { Replay } from "../components/Replay";
import {
  bundles,
  provenance,
  relatedExhibits,
  repositoryUrl,
  verification,
} from "../lib/catalog";
import { downloadJson } from "../lib/download";

export function NotFound() {
  return (
    <section className="shell inner-page">
      <h1>Page not found</h1>
      <p className="page-intro">Browse the collection to find an exhibit.</p>
      <Link className="button primary" to="/museum">
        Open Museum Explorer
      </Link>
    </section>
  );
}

export function Exhibit() {
  const { slug } = useParams();
  const bundle = bundles.find(({ exhibit }) => exhibit.slug === slug);
  if (!bundle) return <NotFound />;
  const { exhibit } = bundle;
  const related = relatedExhibits(exhibit);
  return (
    <article className="shell inner-page exhibit-detail">
      <Link className="text-link back-link" to="/museum">
        <ArrowLeft size={17} /> Museum Explorer
      </Link>
      <div className="detail-header">
        <div>
          <p className="eyebrow">
            <span className="pixel" /> {exhibit.id} / {exhibit.category}
          </p>
          <h1>{exhibit.title}</h1>
          <p className="page-intro">{exhibit.summary}</p>
        </div>
        <button
          className="button subtle"
          onClick={() => downloadJson(exhibit.id + ".json", bundle)}
        >
          <Download size={18} /> Download JSON
        </button>
      </div>
      <div className="detail-meta">
        <span className={"severity " + exhibit.severity}>
          {exhibit.severity} severity
        </span>
        <span
          className={
            exhibit.sourceType === "documented-incident"
              ? "provenance-tag incident"
              : "provenance-tag"
          }
        >
          {provenance[exhibit.sourceType]}
        </span>
        <span>{verification[exhibit.verificationStatus]}</span>
        <span>Revision {exhibit.revision}</span>
      </div>
      <div className="detail-split">
        <section>
          <h2>Context</h2>
          <p>{exhibit.description}</p>
          <h3>Task</h3>
          <p>{exhibit.task}</p>
          <h3>Environment</h3>
          <p>{exhibit.environment}</p>
        </section>
        <section>
          <h2>Provenance</h2>
          <p>{exhibit.attribution}</p>
          <p>{exhibit.sourceLicense ?? "License unspecified"}</p>
          {exhibit.sourceReferences.map(({ url, title }) => (
            <a className="text-link" key={url} href={url}>
              {title}
              <ArrowUpRight size={14} />
            </a>
          ))}
          {exhibit.agentName && <p>Agent {exhibit.agentName}</p>}
          {exhibit.modelName && (
            <p>
              Model{" "}
              {[exhibit.modelName, exhibit.modelVersion]
                .filter(Boolean)
                .join(" ")}
            </p>
          )}
          <p>Maintained by {exhibit.authors.join(", ")}.</p>
          <p>Tags · {exhibit.tags.join(", ")}</p>
        </section>
      </div>
      <div className="comparison detail-comparison">
        <section>
          <h2>Expected behavior</h2>
          <p>{exhibit.expectedBehavior}</p>
        </section>
        <section>
          <h2>Observed behavior</h2>
          <p>{exhibit.observedBehavior}</p>
        </section>
      </div>
      <section className="detail-section">
        <h2>Execution replay</h2>
        <p>
          Navigate the recorded failure timeline. Marked events show where the
          issue surfaces.
        </p>
        <Replay key={exhibit.id} fixture={bundle.failing} />
      </section>
      <section className="detail-section">
        <h2>Why it failed</h2>
        <p>{exhibit.failureExplanation}</p>
        <h3>Mitigation</h3>
        <p>{exhibit.mitigation}</p>
      </section>
      <section className="detail-section">
        <h2>Failure-to-Fix Lab</h2>
        <p>Both fixtures run through the same declared assertions.</p>
        <Lab key={exhibit.id} bundle={bundle} />
      </section>
      <section className="detail-section detail-split">
        <div>
          <h2>Reproduce locally</h2>
          <CopyCode
            code={
              "npm run cli -- verify " +
              exhibit.id +
              " --fixture failing\nnpm run cli -- verify " +
              exhibit.id +
              " --fixture corrected"
            }
            compact
          />
          <Link className="text-link" to="/toolkit" style={{ marginTop: "0.6rem" }}>
            Open toolkit setup <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div>
          <h2>
            <Fingerprint size={23} /> Glitch Fingerprint
          </h2>
          <p className="fingerprint">{exhibit.fingerprint}</p>
          <div className="actions">
            <Link className="text-link" to="/spec">
              GlitchSpec <ArrowUpRight size={16} />
            </Link>
            {repositoryUrl ? (
              <a
                className="text-link"
                href={
                  repositoryUrl +
                  "/edit/main/exhibits/" +
                  exhibit.id +
                  "/exhibit.json"
                }
              >
                <GitPullRequest size={16} /> Improve on GitHub
              </a>
            ) : (
              <Link className="text-link" to="/contribute">
                <GitPullRequest size={16} /> Improve this exhibit
              </Link>
            )}
          </div>
        </div>
      </section>
      <section className="detail-section">
        <h2>Limitations</h2>
        <ul>
          {exhibit.limitations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      {related.length > 0 && (
        <section className="detail-section">
          <h2>Related exhibits</h2>
          <div className="cards">
            {related.map((item) => (
              <ExhibitCard key={item.id} exhibit={item} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
