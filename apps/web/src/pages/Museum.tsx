import { Grid2X2, List, Search, X } from "lucide-react";
import { parsePath, useSearchParams } from "react-router-dom";
import {
  categories,
  eventTypes,
  severities,
  sourceTypes,
  verificationStatuses,
} from "glitchmuseum-core";
import { ExhibitCard } from "../components/ExhibitCard";
import { bundles, provenance, verification } from "../lib/catalog";

const recordedAgents = Array.from(
  new Set(
    bundles.flatMap(({ exhibit }) =>
      exhibit.agentName ? [exhibit.agentName] : [],
    ),
  ),
).sort();
const filters = [
  ...(recordedAgents.length
    ? [
        {
          key: "agent",
          label: "Recorded agent",
          options: recordedAgents.map((item) => [item, item]),
        },
      ]
    : []),
  {
    key: "event",
    label: "Recorded event",
    options: eventTypes.map((type) => [type, type.replaceAll("_", " ")]),
  },
  {
    key: "category",
    label: "Category",
    options: categories.map((item) => [item, item]),
  },
  {
    key: "severity",
    label: "Severity",
    options: severities.map((item) => [
      item,
      item[0]!.toUpperCase() + item.slice(1),
    ]),
  },
  {
    key: "source",
    label: "Provenance",
    options: sourceTypes.map((item) => [item, provenance[item]]),
  },
  {
    key: "verified",
    label: "Verification",
    options: verificationStatuses.map((item) => [item, verification[item]]),
  },
  {
    key: "sort",
    label: "Sort by",
    options: [
      ["id", "Exhibit ID"],
      ["title", "Title"],
      ["revision", "Latest revision"],
    ],
  },
];

export function Museum() {
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";
  const sort = params.get("sort") ?? "id";
  const list = params.get("view") === "list";
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = bundles
    .map(({ exhibit }) => exhibit)
    .filter(
      (exhibit) =>
        terms.every((term) =>
          [
            exhibit.id,
            exhibit.title,
            exhibit.summary,
            exhibit.category,
            ...exhibit.tags,
            exhibit.agentName ?? "",
            exhibit.modelName ?? "",
            ...exhibit.events.map((event) => event.type.replaceAll("_", " ")),
          ].some((value) => value.toLowerCase().includes(term)),
        ) &&
        (!params.get("agent") || params.get("agent") === exhibit.agentName) &&
        (!params.get("event") ||
          exhibit.events.some((event) => event.type === params.get("event"))) &&
        (!params.get("category") ||
          params.get("category") === exhibit.category) &&
        (!params.get("severity") ||
          params.get("severity") === exhibit.severity) &&
        (!params.get("source") ||
          params.get("source") === exhibit.sourceType) &&
        (!params.get("verified") ||
          params.get("verified") === exhibit.verificationStatus),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title, "en")
        : sort === "revision"
          ? b.revision - a.revision || a.id.localeCompare(b.id)
          : a.id.localeCompare(b.id, "en", { numeric: true }),
    );

  function set(key: string, value: string) {
    // HashRouter writes the URL before React renders the new filter values.
    const next = new URLSearchParams(
      parsePath(window.location.hash.slice(1)).search,
    );
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const source = params.get("source") ?? "";
  const incidentCount = bundles.filter(
    ({ exhibit }) => exhibit.sourceType === "documented-incident",
  ).length;
  const syntheticCount = bundles.filter(
    ({ exhibit }) => exhibit.sourceType === "synthetic",
  ).length;

  return (
    <section className="shell inner-page">
      <p className="eyebrow">
        <span className="pixel" aria-hidden="true" />
        Museum 3.0 · Paired Regression Specimens
      </p>
      <h1>Museum Explorer</h1>
      <p className="page-intro">
        Inspect the evidence behind recurring agent failures—clearly separating
        documented incident reconstructions from synthetic models—and take a
        deterministic regression contract offline.
      </p>
      <div
        className="museum-summary-strip"
        role="group"
        aria-label="Specimen source shortcuts"
      >
        <button
          type="button"
          className="filter-chip"
          aria-pressed={!source}
          onClick={() => set("source", "")}
        >
          All specimens ({bundles.length})
        </button>
        <button
          type="button"
          className="filter-chip"
          aria-pressed={source === "documented-incident"}
          onClick={() =>
            set(
              "source",
              source === "documented-incident" ? "" : "documented-incident",
            )
          }
        >
          Documented incidents ({incidentCount})
        </button>
        <button
          type="button"
          className="filter-chip"
          aria-pressed={source === "synthetic"}
          onClick={() =>
            set("source", source === "synthetic" ? "" : "synthetic")
          }
        >
          Synthetic models ({syntheticCount})
        </button>
      </div>
      <div className="filters">
        <div className="search-field">
          <Search size={20} aria-hidden="true" />
          <input
            aria-label="Search exhibits"
            placeholder="Search by title, ID, or tag"
            value={search}
            maxLength={120}
            onChange={(event) => set("q", event.target.value)}
          />
          {search && (
            <button
              className="icon-button"
              aria-label="Clear search"
              onClick={() => set("q", "")}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <div className="filter-fields">
          {filters.map(({ key, label, options }) => (
            <label key={key}>
              {label}
              <select
                name={key}
                value={params.get(key) ?? (key === "sort" ? "id" : "")}
                onChange={(event) => set(key, event.target.value)}
              >
                {key !== "sort" && <option value="">All</option>}
                {options.map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      <div className="results-bar">
        <p role="status">
          {matches.length} {matches.length === 1 ? "exhibit" : "exhibits"}
        </p>
        <div className="actions">
          <button
            className="button text-button"
            onClick={() => setParams({}, { replace: true })}
          >
            Reset filters
          </button>
          <div className="segments" role="group" aria-label="Layout">
            <button
              aria-pressed={!list}
              aria-label="Grid view"
              onClick={() => set("view", "")}
            >
              <Grid2X2 size={16} />
            </button>
            <button
              aria-pressed={list}
              aria-label="List view"
              onClick={() => set("view", "list")}
            >
              <List size={17} />
            </button>
          </div>
        </div>
      </div>
      {matches.length ? (
        <div className={"cards" + (list ? " list-view" : "")}>
          {matches.map((exhibit) => (
            <ExhibitCard key={exhibit.id} exhibit={exhibit} headingLevel={2} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <h2>No exhibits found</h2>
          <p>Try a shorter search or clear the filters.</p>
        </div>
      )}
    </section>
  );
}
