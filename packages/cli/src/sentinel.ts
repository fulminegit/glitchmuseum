import { watch } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  analyzeFixtureAnomalies,
  buildSafeSentinelReport,
  createSentinelSessionRecord,
  importUniversalTrace,
  maxJsonBytes,
  mergeSentinelSessions,
  parseJson,
  validateFixture,
  type AnomalySeverity,
  type Fixture,
  type SentinelSessionRecord,
} from "glitchmuseum-core";

export interface SentinelConfig {
  version: "1.0.0";
  enabled: boolean;
  watchedDirs: string[];
  format: string;
  maxSessions: number;
  maxFileBytes: number;
  exhibitIdPrefix: string;
}

export interface SentinelFileCursor {
  mtimeMs: number;
  size: number;
  sessionHash: string;
}

export interface SentinelStore {
  version: "1.0.0";
  state: "stopped" | "running" | "paused";
  updatedAt: string;
  cursors: Record<string, SentinelFileCursor>;
  sessions: SentinelSessionRecord[];
}

const sentinelDirName = ".glitchmuseum";
const configFileName = "sentinel.config.json";
const storeFileName = "sentinel.store.json";
const traceExtension = /[.](json|jsonl|ndjson)$/i;

function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

async function resolveAuthorizedDir(root: string, dirArg: string): Promise<{
  absolute: string;
  relativePath: string;
}> {
  if (dirArg.includes(":")) {
    throw new Error("Watched directory must be a relative workspace path.");
  }
  const candidate = resolve(root, dirArg);
  if (!within(root, candidate)) {
    throw new Error(
      "Sentinel only monitors authorized directories inside the current working directory.",
    );
  }
  const real = await realpath(candidate).catch(
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return candidate;
      throw err;
    },
  );
  if (!within(root, real)) {
    throw new Error(
      "Resolved watched directory escapes the current working directory.",
    );
  }
  const rel = relative(root, real).replaceAll("\\", "/") || ".";
  return { absolute: real, relativePath: rel };
}

async function sentinelPaths() {
  const root = await realpath(process.cwd());
  const dir = join(root, sentinelDirName);
  return {
    root,
    dir,
    configPath: join(dir, configFileName),
    storePath: join(dir, storeFileName),
  };
}

async function readConfig(configPath: string): Promise<SentinelConfig | null> {
  try {
    const raw = await readFile(configPath, "utf8");
    const parsed = parseJson(raw) as Partial<SentinelConfig>;
    if (!Array.isArray(parsed.watchedDirs)) return null;
    return {
      version: "1.0.0",
      enabled: parsed.enabled !== false,
      watchedDirs: parsed.watchedDirs.filter(
        (item): item is string => typeof item === "string" && item.length > 0,
      ),
      format: typeof parsed.format === "string" ? parsed.format : "auto",
      maxSessions:
        typeof parsed.maxSessions === "number" && parsed.maxSessions > 0
          ? Math.min(1000, Math.floor(parsed.maxSessions))
          : 200,
      maxFileBytes:
        typeof parsed.maxFileBytes === "number" && parsed.maxFileBytes > 0
          ? Math.min(maxJsonBytes, Math.floor(parsed.maxFileBytes))
          : maxJsonBytes,
      exhibitIdPrefix:
        typeof parsed.exhibitIdPrefix === "string" &&
        /^GM-[0-9]{3,8}$/.test(parsed.exhibitIdPrefix)
          ? parsed.exhibitIdPrefix
          : "GM-900001",
    };
  } catch {
    return null;
  }
}

async function readStore(storePath: string): Promise<SentinelStore> {
  try {
    const raw = await readFile(storePath, "utf8");
    const parsed = parseJson(raw, 4 * maxJsonBytes) as Partial<SentinelStore>;
    return {
      version: "1.0.0",
      state:
        parsed.state === "running" ||
        parsed.state === "paused" ||
        parsed.state === "stopped"
          ? parsed.state
          : "stopped",
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
      cursors:
        parsed.cursors && typeof parsed.cursors === "object"
          ? (parsed.cursors as Record<string, SentinelFileCursor>)
          : {},
      sessions: Array.isArray(parsed.sessions)
        ? (parsed.sessions as SentinelSessionRecord[])
        : [],
    };
  } catch {
    return {
      version: "1.0.0",
      state: "stopped",
      updatedAt: new Date().toISOString(),
      cursors: {},
      sessions: [],
    };
  }
}

async function writeStore(dir: string, storePath: string, store: SentinelStore) {
  await mkdir(dir, { recursive: true });
  store.updatedAt = new Date().toISOString();
  await writeFile(storePath, JSON.stringify(store, null, 2) + "\n", "utf8");
}

function parseTraceOrFixture(
  text: string,
  format: string,
  exhibitId: string,
): { fixture: Fixture; sourceFormat: string } {
  // First check if file is already a validated GlitchSpec Fixture
  try {
    const parsed = parseJson(text);
    const asObj =
      typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)
        : undefined;
    if (asObj && asObj.schemaVersion === "1.0.0" && asObj.exhibitId && asObj.events) {
      return { fixture: validateFixture(parsed), sourceFormat: "glitchspec-fixture" };
    }
  } catch {
    // Fall through to universal trace importer (handles JSONL / provider formats)
  }
  const imported = importUniversalTrace(text, exhibitId, format);
  return {
    fixture: imported.fixture,
    sourceFormat: imported.provenance.sourceFormat,
  };
}

export async function sentinelInit(options: {
  dir?: string | undefined;
  format?: string | undefined;
  dryRun?: boolean | undefined;
  force?: boolean | undefined;
}) {
  const { root, dir, configPath } = await sentinelPaths();
  const watchTarget = options.dir ?? "traces";
  const resolved = await resolveAuthorizedDir(root, watchTarget);
  const existing = await readConfig(configPath);
  if (existing && !options.force) {
    throw new Error(
      "Sentinel configuration already exists. Pass --force to overwrite.",
    );
  }
  const config: SentinelConfig = {
    version: "1.0.0",
    enabled: true,
    watchedDirs: [resolved.relativePath],
    format: options.format ?? "auto",
    maxSessions: 200,
    maxFileBytes: maxJsonBytes,
    exhibitIdPrefix: "GM-900001",
  };
  if (!options.dryRun) {
    await mkdir(dir, { recursive: true });
    await writeFile(configPath, JSON.stringify(config, null, 2) + "\n", "utf8");
  }
  return {
    dryRun: Boolean(options.dryRun),
    configPath: relative(root, configPath).replaceAll("\\", "/"),
    config,
  };
}

export async function sentinelScan(options: {
  dir?: string | undefined;
  format?: string | undefined;
}) {
  const { root, dir, configPath, storePath } = await sentinelPaths();
  const config = await readConfig(configPath);
  const dirsToScan = options.dir
    ? [options.dir]
    : config?.watchedDirs ?? [];
  if (!dirsToScan.length) {
    throw new Error(
      "No authorized Sentinel directory configured. Run `glitchmuseum sentinel init --dir <subdir>` or pass `--dir <subdir>`.",
    );
  }
  const format = options.format ?? config?.format ?? "auto";
  const maxFileBytes = config?.maxFileBytes ?? maxJsonBytes;
  const maxSessions = config?.maxSessions ?? 200;
  const exhibitId = config?.exhibitIdPrefix ?? "GM-900001";

  const store = await readStore(storePath);
  const incoming: SentinelSessionRecord[] = [];
  const errors: { file: string; reason: string }[] = [];
  let filesScanned = 0;
  let unchangedSkipped = 0;

  for (const dirArg of dirsToScan) {
    const resolved = await resolveAuthorizedDir(root, dirArg);
    let entries;
    try {
      entries = await readdir(resolved.absolute, { withFileTypes: true });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        errors.push({
          file: resolved.relativePath,
          reason: "Authorized directory does not exist yet.",
        });
        continue;
      }
      throw err;
    }

    for (const entry of entries) {
      if (!entry.isFile() || !traceExtension.test(entry.name)) continue;
      const fullPath = join(resolved.absolute, entry.name);
      const realFile = await realpath(fullPath);
      if (!within(root, realFile)) continue;

      const fileStat = await stat(realFile);
      if (!fileStat.isFile()) continue;
      const relKey = relative(root, realFile).replaceAll("\\", "/");
      if (fileStat.size > maxFileBytes) {
        errors.push({
          file: relKey,
          reason: `Skipped file larger than ${maxFileBytes} bytes.`,
        });
        continue;
      }

      const priorCursor = store.cursors[relKey];
      if (
        priorCursor &&
        priorCursor.mtimeMs === fileStat.mtimeMs &&
        priorCursor.size === fileStat.size
      ) {
        unchangedSkipped += 1;
        continue;
      }

      filesScanned += 1;
      try {
        const text = await readFile(realFile, "utf8");
        const { fixture, sourceFormat } = parseTraceOrFixture(
          text,
          format,
          exhibitId,
        );
        const analysis = analyzeFixtureAnomalies(fixture);
        const record = createSentinelSessionRecord(analysis, {
          sourceFormat,
          sourceLabel: relKey,
        });
        incoming.push(record);
        store.cursors[relKey] = {
          mtimeMs: fileStat.mtimeMs,
          size: fileStat.size,
          sessionHash: record.sessionHash,
        };
      } catch (err) {
        errors.push({
          file: relKey,
          reason: err instanceof Error ? err.message : "Failed to parse trace.",
        });
      }
    }
  }

  const merged = mergeSentinelSessions(store.sessions, incoming, maxSessions);
  store.sessions = merged.sessions;
  await writeStore(dir, storePath, store);

  return {
    watchedDirs: dirsToScan,
    filesScanned,
    unchangedSkipped,
    added: merged.added,
    duplicatesSkipped: merged.duplicatesSkipped,
    totalSessions: store.sessions.length,
    flaggedSessions: store.sessions.filter(
      (s) => s.status === "anomalies-detected",
    ).length,
    errors,
    newRecords: incoming.map((r) => ({
      id: r.id,
      sourceFormat: r.sourceFormat,
      status: r.status,
      highestSeverity: r.highestSeverity,
      anomalyCount: r.anomalyCount,
      safetyCount: r.safetyCount,
    })),
  };
}

export async function sentinelStart(options: {
  dir?: string | undefined;
  format?: string | undefined;
  intervalMs?: number | undefined;
  maxCycles?: number | undefined;
  onAlert?: ((message: string) => void) | undefined;
}) {
  const { root, dir, configPath, storePath } = await sentinelPaths();
  const config = await readConfig(configPath);
  const dirsToWatch = options.dir ? [options.dir] : config?.watchedDirs ?? [];
  if (!dirsToWatch.length) {
    throw new Error(
      "No authorized Sentinel directory configured. Run `glitchmuseum sentinel init --dir <subdir>` first.",
    );
  }

  const resolvedDirs = await Promise.all(
    dirsToWatch.map((d) => resolveAuthorizedDir(root, d)),
  );
  const store = await readStore(storePath);
  store.state = "running";
  await writeStore(dir, storePath, store);

  const intervalMs = Math.max(100, Math.min(60_000, options.intervalMs ?? 1500));
  const maxCycles = options.maxCycles;
  let cycles = 0;
  let totalAdded = 0;
  let stopped = false;

  const watchers: ReturnType<typeof watch>[] = [];
  let dirty = true;

  for (const target of resolvedDirs) {
    await mkdir(target.absolute, { recursive: true });
    try {
      const watcher = watch(target.absolute, () => {
        dirty = true;
      });
      watchers.push(watcher);
    } catch {
      // Fall back cleanly to bounded polling if fs.watch is unavailable on the filesystem
    }
  }

  const onSignal = () => {
    stopped = true;
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  try {
    while (!stopped) {
      const current = await readStore(storePath);
      if (current.state === "stopped") break;
      if (current.state !== "paused" && dirty) {
        dirty = false;
        const result = await sentinelScan({
          dir: options.dir,
          format: options.format,
        });
        totalAdded += result.added;
        for (const rec of result.newRecords) {
          if (rec.status === "anomalies-detected") {
            options.onAlert?.(
              `[Sentinel Alert] ${rec.id} (${rec.sourceFormat}): ${rec.anomalyCount} anomalies, ${rec.safetyCount} safety findings [${rec.highestSeverity}]`,
            );
          }
        }
      }
      cycles += 1;
      if (maxCycles !== undefined && cycles >= maxCycles) break;
      await new Promise((resolveTimer) => setTimeout(resolveTimer, intervalMs));
    }
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    for (const watcher of watchers) watcher.close();
    const finalStore = await readStore(storePath);
    if (finalStore.state === "running") {
      finalStore.state = "stopped";
      await writeStore(dir, storePath, finalStore);
    }
  }

  return {
    cycles,
    totalAdded,
    state: "stopped" as const,
  };
}

export async function sentinelSetState(
  nextState: "paused" | "running" | "stopped",
) {
  const { dir, storePath } = await sentinelPaths();
  const store = await readStore(storePath);
  store.state = nextState;
  await writeStore(dir, storePath, store);
  return { state: store.state, updatedAt: store.updatedAt };
}

export async function sentinelStatus() {
  const { configPath, storePath } = await sentinelPaths();
  const config = await readConfig(configPath);
  const store = await readStore(storePath);
  return {
    configured: config !== null,
    enabled: config?.enabled ?? false,
    state: store.state,
    watchedDirs: config?.watchedDirs ?? [],
    format: config?.format ?? "auto",
    maxSessions: config?.maxSessions ?? 200,
    totalSessions: store.sessions.length,
    flaggedSessions: store.sessions.filter(
      (s) => s.status === "anomalies-detected",
    ).length,
    totalAnomalies: store.sessions.reduce((sum, s) => sum + s.anomalyCount, 0),
    totalSafetyFindings: store.sessions.reduce(
      (sum, s) => sum + s.safetyCount,
      0,
    ),
    updatedAt: store.updatedAt,
  };
}

export async function sentinelReport(options: {
  severity?: AnomalySeverity | undefined;
  markdown?: boolean | undefined;
}) {
  const { storePath } = await sentinelPaths();
  const store = await readStore(storePath);
  const filtered = options.severity
    ? store.sessions.filter((s) => s.highestSeverity === options.severity)
    : store.sessions;
  const safe = buildSafeSentinelReport(filtered);
  if (options.markdown) {
    const lines = [
      "# GlitchMuseum Sentinel Report",
      "",
      `- Generated: ${safe.generatedAt}`,
      `- Sessions: ${safe.totals.sessions} (${safe.totals.flaggedSessions} flagged, ${safe.totals.cleanSessions} clean)`,
      `- Total anomalies: ${safe.totals.anomalies}`,
      `- Total safety findings: ${safe.totals.safetyFindings}`,
      "",
      ...safe.sessions.map(
        (s) =>
          `- Session #${s.number} [${s.status}] (${s.sourceFormat}, severity: ${s.highestSeverity}, events: ${s.eventCount}, categories: ${s.anomalyCategories.join(", ") || "none"})`,
      ),
      "",
      "Privacy note: This allowlisted report omits raw trace payloads, file paths, and tool arguments.",
      "",
    ];
    return { report: safe, markdown: lines.join("\n") };
  }
  return { report: safe };
}

export async function sentinelPurge(confirm: boolean) {
  if (!confirm) {
    throw new Error(
      "Refusing to delete Sentinel data without explicit confirmation. Pass --confirm.",
    );
  }
  const { storePath } = await sentinelPaths();
  await rm(storePath, { force: true });
  return { purged: true };
}
