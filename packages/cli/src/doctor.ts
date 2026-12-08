import { access, realpath } from "node:fs/promises";
import { join } from "node:path";
import { readWorkspaceText } from "./workspace-fs.js";
import { maxJsonBytes, listTraceAdapters, parseJson, type Bundle, type Pack } from "glitchmuseum-core";

export interface DoctorCheck {
  name: string;
  status: "ok" | "warn" | "info";
  detail: string;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read-only local workspace & runtime diagnostic.
 * Never reads credentials, environment tokens, or private user directories,
 * and never modifies system or workspace configuration.
 */
export async function runDoctor(catalog: { bundles: Bundle[]; packs: Pack[] }) {
  const checks: DoctorCheck[] = [];

  // 1. Node.js compatibility
  const major = Number(process.versions.node.split(".")[0]);
  const nodeSupported = major === 24 || major === 26;
  checks.push({
    name: "node-version",
    status: nodeSupported ? "ok" : "warn",
    detail: `Node ${process.version} (documented LTS targets: Node 24 or 26).`,
  });

  // 2. Bundled catalog integrity
  checks.push({
    name: "bundled-catalog",
    status: catalog.bundles.length > 0 && catalog.packs.length > 0 ? "ok" : "warn",
    detail: `${catalog.bundles.length} exhibits, ${catalog.packs.length} packs, ${listTraceAdapters().length} trace adapters ready offline.`,
  });

  // 3. Workspace Sentinel & GlitchGuard configuration (cwd-only)
  const root = await realpath(process.cwd());
  const sentinelCfg = join(root, ".glitchmuseum", "sentinel.config.json");
  const guardCfg = join(root, ".glitchmuseum", "guard.json");

  if (await fileExists(sentinelCfg)) {
    try {
      const parsed = parseJson(await readWorkspaceText(sentinelCfg, maxJsonBytes)) as {
        watchedDirs?: unknown[];
      };
      checks.push({
        name: "sentinel-config",
        status: "ok",
        detail: `Configured (${Array.isArray(parsed.watchedDirs) ? parsed.watchedDirs.length : 0} watched directory entry/entries).`,
      });
    } catch {
      checks.push({
        name: "sentinel-config",
        status: "warn",
        detail: ".glitchmuseum/sentinel.config.json exists but failed JSON validation.",
      });
    }
  } else {
    checks.push({
      name: "sentinel-config",
      status: "info",
      detail: "Not configured (opt-in). Run `glitchmuseum sentinel init --dir traces` to enable.",
    });
  }

  if (await fileExists(guardCfg)) {
    try {
      const parsed = parseJson(await readWorkspaceText(guardCfg, maxJsonBytes)) as {
        contracts?: unknown[];
      };
      checks.push({
        name: "guard-baseline",
        status: "ok",
        detail: `Configured (${Array.isArray(parsed.contracts) ? parsed.contracts.length : 0} pinned contract(s)).`,
      });
    } catch {
      checks.push({
        name: "guard-baseline",
        status: "warn",
        detail: ".glitchmuseum/guard.json exists but failed JSON validation.",
      });
    }
  } else {
    checks.push({
      name: "guard-baseline",
      status: "info",
      detail: "Not configured. Run `glitchmuseum guard init` to establish a regression baseline.",
    });
  }

  checks.push(
    { name: "git-cli", status: "info", detail: "Git is optional for local evaluation." },
    { name: "python-runtime", status: "info", detail: "Python 3.10+ is needed only for the Python SDK." },
    { name: "container-sandbox", status: "info", detail: "The bundled runner is in-process-simulated. External sandbox availability is unverified." },
  );

  const warnings = checks.filter((c) => c.status === "warn").length;
  return {
    format: "glitchmuseum-doctor-v1" as const,
    platform: process.platform,
    status: warnings === 0 ? ("healthy" as const) : ("warnings" as const),
    checks,
  };
}
