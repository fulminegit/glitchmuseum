import { discardDiffHandoff } from "./lib/workspaceBridge";
import { lazy, StrictMode, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowUpRight, Github, Moon, Search, Sun } from "lucide-react";
import {
  HashRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import { Home } from "./pages/Home";

import { repositoryUrl } from "./lib/catalog";
import "./styles.css";

const SiteSearch = lazy(() => import("./components/SiteSearch"));
const Sentinel = lazy(() => import("./pages/Sentinel"));
const Museum = lazy(() =>
  import("./pages/Museum").then(({ Museum }) => ({ default: Museum })),
);
const Exhibit = lazy(() =>
  import("./pages/Exhibit").then(({ Exhibit }) => ({ default: Exhibit })),
);
const NotFound = lazy(() =>
  import("./pages/Exhibit").then(({ NotFound }) => ({ default: NotFound })),
);
const Contribute = lazy(() =>
  import("./pages/Resources").then(({ Contribute }) => ({
    default: Contribute,
  })),
);
const Packs = lazy(() =>
  import("./pages/Resources").then(({ Packs }) => ({ default: Packs })),
);
const Spec = lazy(() =>
  import("./pages/Resources").then(({ Spec }) => ({ default: Spec })),
);
const Toolkit = lazy(() =>
  import("./pages/Resources").then(({ Toolkit }) => ({ default: Toolkit })),
);
const Builder = lazy(() => import("./pages/Builder"));
const Demo = lazy(() => import("./pages/Demo"));
const Compare = lazy(() => import("./pages/Compare"));
const Benchmark = lazy(() => import("./pages/Benchmark"));
const Chaos = lazy(() => import("./pages/Chaos"));
const Portal = lazy(() =>
  import("./pages/Portal").then(({ Portal }) => ({ default: Portal })),
);
const Registry = lazy(() =>
  import("./pages/Portal").then(({ Registry }) => ({ default: Registry })),
);
const Activity = lazy(() =>
  import("./pages/Portal").then(({ Activity }) => ({ default: Activity })),
);
const studio = (
  <Suspense
    fallback={
      <p className="shell route-loading" role="status">
        Loading Studio…
      </p>
    }
  >
    <Builder />
  </Suspense>
);
const mark = import.meta.env.BASE_URL + "mark.svg";

function initialTheme(): "dark" | "light" {
  try {
    const saved = window.localStorage.getItem("gm-theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Ignore storage restriction
  }
  return "dark";
}

function Brand() {
  return (
    <Link to="/" className="brand">
      <img src={mark} width={34} height={34} alt="" />
      <span>
        GlitchMuseum<span className="brand-dot">.</span>
      </span>
    </Link>
  );
}

function App() {
  const location = useLocation();
  useEffect(() => {
    if (location.pathname !== "/studio/compare") discardDiffHandoff();
  }, [location.key, location.pathname]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("gm-theme", theme);
    } catch {
      // Ignore storage restriction
    }
  }, [theme]);

  useEffect(() => {
    function openSearch(event: globalThis.KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", openSearch);
    return () => window.removeEventListener("keydown", openSearch);
  }, []);
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(location.pathname);
  useEffect(() => {
    if (lastPath.current !== location.pathname) {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
      lastPath.current = location.pathname;
    }
  }, [location.pathname]);

  return (
    <>
      <a
        className="skip"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="site-header">
        <div className="shell header-layout">
          <Brand />
          <nav aria-label="Main navigation">
            <NavLink to="/museum">Museum</NavLink>
            <NavLink to="/sentinel">Sentinel</NavLink>
            <NavLink
              to="/studio"
              end
              aria-current={
                location.pathname === "/builder" ? "page" : undefined
              }
            >
              Studio
            </NavLink>
            <NavLink to="/studio/compare">Diff</NavLink>
            <NavLink to="/lab">Lab</NavLink>
            <NavLink to="/packs">Packs</NavLink>
            <NavLink to="/docs">Docs</NavLink>
          </nav>
          <div className="header-actions">
            <button
              type="button"
              className="header-search"
              aria-label="Search site"
              aria-haspopup="dialog"
              aria-keyshortcuts="Control+K Meta+K"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={16} aria-hidden="true" />
              <span>Search</span>
              <kbd className="kbd-hint" aria-hidden="true">
                Ctrl K
              </kbd>
            </button>
            <button
              type="button"
              className="header-search theme-toggle"
              aria-label={
                theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              aria-pressed={theme === "light"}
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            >
              {theme === "dark" ? (
                <Sun size={16} aria-hidden="true" />
              ) : (
                <Moon size={16} aria-hidden="true" />
              )}
            </button>
            {repositoryUrl ? (
              <a
                className="header-link"
                href={repositoryUrl}
                aria-label="GitHub"
              >
                <Github size={17} aria-hidden="true" />{" "}
                <span className="header-screen-label">GitHub</span>{" "}
                <ArrowUpRight size={13} aria-hidden="true" />
              </a>
            ) : (
              <Link className="header-link" to="/toolkit">
                Toolkit <ArrowUpRight size={13} />
              </Link>
            )}
          </div>
        </div>
      </header>
      {searchOpen && (
        <Suspense
          fallback={
            <p className="search-loading" role="status">
              Loading search…
            </p>
          }
        >
          <SiteSearch onClose={() => setSearchOpen(false)} />
        </Suspense>
      )}
      <main id="main" tabIndex={-1} ref={main}>
        <Suspense
          fallback={
            <p className="shell route-loading" role="status">
              Loading page…
            </p>
          }
        >
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/museum" element={<Museum />} />
            <Route path="/museum/:slug" element={<Exhibit />} />
            <Route
              path="/sentinel"
              element={
                <Suspense
                  fallback={
                    <p className="shell route-loading" role="status">
                      Loading Sentinel…
                    </p>
                  }
                >
                  <Sentinel />
                </Suspense>
              }
            />
            <Route path="/studio" element={studio} />
            <Route path="/builder" element={studio} />
            <Route
              path="/studio/compare"
              element={
                <Suspense
                  fallback={
                    <p className="shell route-loading" role="status">
                      Loading Agent Diff…
                    </p>
                  }
                >
                  <Compare />
                </Suspense>
              }
            />
            <Route
              path="/lab"
              element={
                <Suspense
                  fallback={
                    <p className="shell route-loading" role="status">
                      Loading Lab…
                    </p>
                  }
                >
                  <Demo />
                </Suspense>
              }
            />
            <Route
              path="/lab/chaos"
              element={
                <Suspense
                  fallback={
                    <p className="shell route-loading" role="status">
                      Loading scenarios…
                    </p>
                  }
                >
                  <Chaos />
                </Suspense>
              }
            />
            <Route
              path="/lab/benchmark"
              element={
                <Suspense
                  fallback={
                    <p className="shell route-loading" role="status">
                      Loading benchmark…
                    </p>
                  }
                >
                  <Benchmark />
                </Suspense>
              }
            />
            <Route path="/packs" element={<Packs />} />
            <Route
              path="/docs"
              element={
                <Suspense
                  fallback={
                    <p className="shell route-loading" role="status">
                      Loading documentation…
                    </p>
                  }
                >
                  <Portal />
                </Suspense>
              }
            />
            <Route
              path="/registry"
              element={
                <Suspense
                  fallback={
                    <p className="shell route-loading" role="status">
                      Loading registry…
                    </p>
                  }
                >
                  <Registry />
                </Suspense>
              }
            />
            <Route
              path="/activity"
              element={
                <Suspense
                  fallback={
                    <p className="shell route-loading" role="status">
                      Loading activity…
                    </p>
                  }
                >
                  <Activity />
                </Suspense>
              }
            />
            <Route path="/spec" element={<Spec />} />
            <Route path="/toolkit" element={<Toolkit />} />
            <Route path="/contribute" element={<Contribute />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <footer className="site-footer">
        <div className="shell footer-grid">
          <div className="footer-brand">
            <Brand />
            <p>
              Open-source, local-first regression testing for AI agent evidence.
              Runs offline with zero paid APIs.
            </p>
            <p className="footer-license">
              Apache-2.0 software &amp; schemas · CC BY 4.0 exhibits &amp; docs
            </p>
          </div>
          <nav className="footer-columns" aria-label="Footer navigation">
            <div className="footer-col">
              <p className="footer-col-title">Platform</p>
              <Link to="/museum">Museum</Link>
              <Link to="/sentinel">Sentinel</Link>
              <Link to="/studio">Studio</Link>
              <Link to="/studio/compare">Agent Diff</Link>
              <Link to="/lab">Failure-to-Fix Lab</Link>
            </div>
            <div className="footer-col">
              <p className="footer-col-title">Developers</p>
              <Link to="/docs">Documentation</Link>
              <Link to="/toolkit">Toolkit &amp; SDKs</Link>
              <Link to="/spec">GlitchSpec 1.0.0</Link>
              <Link to="/packs">Glitch Packs</Link>
              <Link to="/lab/benchmark">Benchmark Lab</Link>
            </div>
            <div className="footer-col">
              <p className="footer-col-title">Project</p>
              <Link to="/registry">Fixture Registry</Link>
              <Link to="/lab/chaos">MCP Chaos Lab</Link>
              <Link to="/contribute">Contribute</Link>
              {import.meta.env.PROD && (
                <a href={import.meta.env.BASE_URL + "third-party-licenses.txt"}>
                  Licenses
                </a>
              )}
              {repositoryUrl && (
                <a href={repositoryUrl}>
                  GitHub <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              )}
            </div>
          </nav>
        </div>
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
