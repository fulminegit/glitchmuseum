import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { Exhibit } from "glitchmuseum-core";
import { exhibitRoute, provenance, verification } from "../lib/catalog";

export function ExhibitCard({
  exhibit,
  headingLevel = 3,
}: {
  exhibit: Exhibit;
  headingLevel?: 2 | 3;
}) {
  const isIncident = exhibit.sourceType === "documented-incident";
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <article className={isIncident ? "exhibit-card is-incident" : "exhibit-card"}>
      <div className="card-index">
        <span>{exhibit.id}</span>
        <span className={"severity " + exhibit.severity}>
          {exhibit.severity}
        </span>
      </div>
      <div className="card-details">
        <p className="card-category">{exhibit.category}</p>
        <Heading className="card-title">
          <Link to={exhibitRoute(exhibit)}>
            <span>{exhibit.title}</span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </Heading>
        <p>{exhibit.summary}</p>
      </div>
      <div className="card-footer">
        <span className={isIncident ? "provenance-tag incident" : "provenance-tag"}>
          {provenance[exhibit.sourceType]}
        </span>
        <span>{verification[exhibit.verificationStatus]}</span>
      </div>
    </article>
  );
}
