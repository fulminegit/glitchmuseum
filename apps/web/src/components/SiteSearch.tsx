import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { Link } from "react-router-dom";
import { bundles, exhibitRoute } from "../lib/catalog";

const destinations = [
  ["Museum Explorer", "/museum", "browse exhibits categories failures documented incidents"],
  ["GlitchMuseum Sentinel", "/sentinel", "monitor watch anomalies safety synthesize failure-to-test glitchguard workspace"],
  ["Agent Studio", "/studio", "import trace redaction contracts builder"],
  ["Agent Diff", "/studio/compare", "compare evidence payload replay diff"],
  ["Failure-to-Fix Lab", "/lab", "verify regression tests assertions"],
  ["MCP Chaos Lab", "/lab/chaos", "faults scenarios tool errors seeded f1"],
  ["Benchmark Lab", "/lab/benchmark", "performance timing corpus recall precision wilson"],
  ["Registry", "/registry", "catalog fixtures downloadable artifacts"],
  ["Session history", "/activity", "dashboard verdicts"],
  ["Developer documentation", "/docs", "guides how to compatibility matrix quickstart"],
  ["Toolkit", "/toolkit", "npm cli python mcp vscode integration github action ci"],
  ["GlitchSpec", "/spec", "json schema contract fingerprint"],
  ["Glitch Packs", "/packs", "downloads portable bundle pack"],
  ["Contribute", "/contribute", "issues submit exhibit"],
].map(([label, path, words]) => ({
  label: label!,
  path: path!,
  detail: "Page",
  words: words!,
}));
const entries = [
  ...destinations,
  ...bundles.map(({ exhibit }) => ({
    label: exhibit.title,
    path: exhibitRoute(exhibit),
    detail: exhibit.id,
    words: [exhibit.category, ...exhibit.tags].join(" "),
  })),
];

export default function SiteSearch({ onClose }: { onClose: () => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = entries.filter(({ label, detail, words }) => {
    const haystack = (label + " " + detail + " " + words).toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });

  useEffect(() => {
    const dialog = panel.current;
    if (!dialog?.open) dialog?.showModal();
    input.current?.focus();
  }, []);

  function moveFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      panel.current?.close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const links = Array.from(results.current?.querySelectorAll("a") ?? []);
    if (!links.length) return;
    const step = event.key === "ArrowDown" ? 1 : -1;
    const active = links.findIndex((link) => link === document.activeElement);
    const position = active < 0 && step < 0 ? links.length - 1 : active + step;
    event.preventDefault();
    if (position < 0 || position >= links.length) input.current?.focus();
    else links[position]?.focus();
  }

  return (
    <dialog
      className="site-search"
      ref={panel}
      aria-labelledby="site-search-heading"
      onClose={onClose}
      onKeyDown={moveFocus}
    >
      <div className="site-search-head">
        <h2 id="site-search-heading">Search GlitchMuseum</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close search"
          onClick={() => panel.current?.close()}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <label className="search-field">
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          aria-label="Find a page or exhibit"
          placeholder="Try GM-001 or Agent Diff"
          type="search"
          maxLength={100}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter")
              results.current?.querySelector("a")?.click();
          }}
        />
      </label>
      <p className="site-search-count" role="status">
        {matches.length} {matches.length === 1 ? "match" : "matches"}
      </p>
      <ul className="site-search-results" ref={results}>
        {matches.map(({ label, path, detail }) => (
          <li key={path}>
            <Link to={path} onClick={() => panel.current?.close()}>
              <span>{label}</span>
              <small>{detail}</small>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      {matches.length === 0 && (
        <p className="site-search-empty">
          Try an exhibit ID, a tool name, or a page title.
        </p>
      )}
    </dialog>
  );
}
