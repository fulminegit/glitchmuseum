import { createHash } from "node:crypto";
import { constants, watch } from "node:fs";
import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  analyzeFixtureAnomalies,
  buildSafeSentinelReport,
  clusterSentinelAnomalies,
  compareSentinelSessions,
  createSentinelSessionRecord,
  importUniversalTrace,
  maxJsonBytes,
  mergeSentinelSessions,
  parseJson,
  validateFixture,
  type AnomalyCategory,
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
  ignoreCategories: AnomalyCategory[];
  minSeverity?: AnomalySeverity | undefined;
}

export interface SentinelFileCursor {
  mtimeMs: number;
  size: number;
  contentHash: string;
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

/**
 * Walks every path component from `root` to `targetPath` using `lstat` so
 * intermediate symlink/junction swaps are caught even on platforms where
 * O_NOFOLLOW is unavailable (Windows) or only protects the final component.
 */
async function assertNoSymlinkAncestors(
  root: string,
  targetPath: string,
): Promise<void> {
  if (!within(root, targetPath)) {
    throw new Error("Path escapes the current working directory.");
  }
  const rel = relative(root, targetPath);
  if (!rel || rel === ".") return;
  const segments = rel.split(/[\\/]+/).filter(Boolean);
  let current = root;
  for (const segment of segments) {
    current = join(current, segment);
    const info = await lstat(current).catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return null;
      throw err;
    });
    if (!info) break;
    if (info.isSymbolicLink()) {
      throw new Error(
        "Sentinel refuses symbolic links or directory junctions in any path component.",
      );
    }
  }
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
  await assertNoSymlinkAncestors(root, candidate);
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

/**
 * Race-resistant bounded file read:
 * walks every ancestor segment via lstat, rejects symlinks/junctions (plus O_NOFOLLOW on POSIX),
 * verifies inode/device identity on the open handle, checks fstat size, detects concurrent growth,
 * and returns raw SHA-256 content hash.
 */
async function readBoundedFileSafe(
  root: string,
  fullPath: string,
  limit: number,
): Promise<{ text: string; size: number; mtimeMs: number; contentHash: string }> {
  await assertNoSymlinkAncestors(root, fullPath);
  const entryStat = await lstat(fullPath);
  if (entryStat.isSymbolicLink() || !entryStat.isFile()) {
    throw new Error("Skipped non-regular file or symbolic link.");
  }
  const realFile = await realpath(fullPath);
  if (!within(root, realFile)) {
    throw new Error("Resolved trace file escapes the current working directory.");
  }
  const handle = await open(
    realFile,
    constants.O_RDONLY |
      (constants.O_NONBLOCK ?? 0) |
      (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit) {
      throw new Error(`Skipped file larger than ${limit} bytes.`);
    }
    if (
      entryStat.ino > 0 &&
      stat.ino > 0 &&
      (stat.ino !== entryStat.ino || stat.dev !== entryStat.dev)
    ) {
      throw new Error(
        "Trace file identity changed concurrently during open (possible path swap).",
      );
    }
    const buffer = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        offset,
        buffer.length - offset,
        offset,
      );
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset > stat.size) {
      throw new Error("Trace file changed concurrently during read.");
    }
    const slice = buffer.subarray(0, offset);
    const contentHash =
      "sha256:" + createHash("sha256").update(slice).digest("hex");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(slice);
    return { text, size: stat.size, mtimeMs: stat.mtimeMs, contentHash };
  } finally {
    await handle.close();
  }
}

/** Detects a likely in-progress partial write (unterminated trailing JSON object/array line). */
function looksLikePartialWrite(text: string): boolean {
  const trimmed = text.trimEnd();
  if (!trimmed.length) return true;
  const lines = trimmed.split(/\r?\n/);
  const lastLine = lines[lines.length - 1]!.trim();
  if (!lastLine) return false;
  if (lastLine.startsWith("{") && !lastLine.endsWith("}")) return true;
  if (lastLine.startsWith("[") && !lastLine.endsWith("]")) return true;
  return false;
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

async function writeAtomic(
  root: string,
  dir: string,
  targetPath: string,
  content: string,
) {
  await assertNoSymlinkAncestors(root, dir);
  await mkdir(dir, { recursive: true });
  await assertNoSymlinkAncestors(root, targetPath);
  const suffix = `${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  const tempPath = `${targetPath}.tmp.${suffix}`;
  try {
    await writeFile(tempPath, content, "utf8");
    await rename(tempPath, targetPath);
  } catch (err) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // EPERM means the process exists but belongs to another user/privilege level.
    return code === "EPERM";
  }
}

async function readLockOwner(
  lockPath: string,
): Promise<{ pid?: number; nonce?: string; startedAt?: number } | null> {
  try {
    const raw = await readFile(lockPath, "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      ...(typeof parsed.pid === "number" && { pid: parsed.pid }),
      ...(typeof parsed.nonce === "string" && { nonce: parsed.nonce }),
      ...(typeof parsed.startedAt === "number" && { startedAt: parsed.startedAt }),
    };
  } catch {
    return null;
  }
}

async function withStoreLock<T>(
  root: string,
  dir: string,
  fn: () => Promise<T>,
): Promise<T> {
  await assertNoSymlinkAncestors(root, dir);
  await mkdir(dir, { recursive: true });
  const lockPath = join(dir, "sentinel.lock");
  const myNonce = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  let acquired = false;
  let activeHolderPid: number | undefined;

  for (let attempt = 0; attempt < 25; attempt++) {
    try {
      const handle = await open(
        lockPath,
        constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY,
      );
      try {
        await handle.writeFile(
          JSON.stringify({ pid: process.pid, nonce: myNonce, startedAt: Date.now() }) + "\n",
          "utf8",
        );
      } finally {
        await handle.close();
      }
      acquired = true;
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw err;
      const owner = await readLockOwner(lockPath);
      if (owner?.pid !== undefined) {
        if (!isPidAlive(owner.pid)) {
          // Owner process is demonstrably gone (ESRCH) -> safe to clean dead lock
          await rm(lockPath, { force: true }).catch(() => undefined);
          continue;
        }
        // Owner PID is alive -> NEVER break an active lock!
        activeHolderPid = owner.pid;
      } else {
        // Unparseable or empty lock file: only clean if older than 30s to avoid racing writer init
        const stale = await lstat(lockPath).catch(() => null);
        if (stale && Date.now() - stale.mtimeMs > 30_000) {
          await rm(lockPath, { force: true }).catch(() => undefined);
          continue;
        }
      }
      await new Promise((res) => setTimeout(res, 25));
    }
  }
  if (!acquired) {
    throw new Error(
      activeHolderPid !== undefined
        ? `Sentinel local store lock is actively held by PID ${activeHolderPid}. Refusing to break an active lock.`
        : "Could not acquire Sentinel local store lock after bounded retries.",
    );
  }
  try {
    return await fn();
  } finally {
    // Only remove the lockfile if our own nonce still owns it
    const current = await readLockOwner(lockPath);
    if (current?.nonce === myNonce) {
      await rm(lockPath, { force: true }).catch(() => undefined);
    }
  }
}

async function readConfig(configPath: string): Promise<SentinelConfig | null> {
  try {
    const raw = await readFile(configPath, "utf8");
    const parsed = parseJson(raw) as Partial<SentinelConfig>;
    if (!Array.isArray(parsed.watchedDirs)) return null;
    const minSev =
      parsed.minSeverity === "low" ||
      parsed.minSeverity === "medium" ||
      parsed.minSeverity === "high" ||
      parsed.minSeverity === "critical"
        ? parsed.minSeverity
        : undefined;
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
      ignoreCategories: Array.isArray(parsed.ignoreCategories)
        ? (parsed.ignoreCategories.filter(
            (x): x is AnomalyCategory => typeof x === "string",
          ) as AnomalyCategory[])
        : [],
      ...(minSev && { minSeverity: minSev }),
    };
  } catch {
    return null;
  }
}

function createFreshStore(): SentinelStore {
  return {
    version: "1.0.0",
    state: "stopped",
    updatedAt: new Date().toISOString(),
    cursors: {},
    sessions: [],
  };
}

async function readStoreWithDiagnostics(storePath: string): Promise<{
  store: SentinelStore;
  recoveredFromCorruption: boolean;
  corruptionBackup?: string | undefined;
}> {
  let raw: string;
  try {
    raw = await readFile(storePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { store: createFreshStore(), recoveredFromCorruption: false };
    }
    throw err;
  }
  try {
    const parsed = parseJson(raw, 8 * maxJsonBytes) as Partial<SentinelStore>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid Sentinel store JSON root.");
    }
    return {
      store: {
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
          parsed.cursors && typeof parsed.cursors === "object" && !Array.isArray(parsed.cursors)
            ? (parsed.cursors as Record<string, SentinelFileCursor>)
            : {},
        sessions: Array.isArray(parsed.sessions)
          ? (parsed.sessions as SentinelSessionRecord[])
          : [],
      },
      recoveredFromCorruption: false,
    };
  } catch {
    const backupPath = `${storePath}.corrupt.${Date.now()}`;
    await rename(storePath, backupPath).catch(() => undefined);
    return {
      store: createFreshStore(),
      recoveredFromCorruption: true,
      corruptionBackup: backupPath,
    };
  }
}

async function readStore(storePath: string): Promise<SentinelStore> {
  const { store } = await readStoreWithDiagnostics(storePath);
  return store;
}

async function writeStore(
  root: string,
  dir: string,
  storePath: string,
  store: SentinelStore,
) {
  store.updatedAt = new Date().toISOString();
  await writeAtomic(root, dir, storePath, JSON.stringify(store, null, 2) + "\n");
}

function parseTraceOrFixture(
  text: string,
  format: string,
  exhibitId: string,
): { fixture: Fixture; sourceFormat: string } {
  try {
    const parsed = parseJson(text);
    const asObj =
      typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)
        : undefined;
    if (
      asObj &&
      asObj.schemaVersion === "1.0.0" &&
      asObj.exhibitId &&
      asObj.events
    ) {
      return {
        fixture: validateFixture(parsed),
        sourceFormat: "glitchspec-fixture",
      };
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
    ignoreCategories: [],
  };
  if (!options.dryRun) {
    await writeAtomic(
      root,
      dir,
      configPath,
      JSON.stringify(config, null, 2) + "\n",
    );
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
  const dirsToScan = options.dir ? [options.dir] : config?.watchedDirs ?? [];
  if (!dirsToScan.length) {
    throw new Error(
      "No authorized Sentinel directory configured. Run `glitchmuseum sentinel init --dir <subdir>` or pass `--dir <subdir>`.",
    );
  }
  const format = options.format ?? config?.format ?? "auto";
  const maxFileBytes = config?.maxFileBytes ?? maxJsonBytes;
  const maxSessions = config?.maxSessions ?? 200;
  const exhibitId = config?.exhibitIdPrefix ?? "GM-900001";
  const ignoreCategories = config?.ignoreCategories ?? [];
  const minSeverity = config?.minSeverity;

  return withStoreLock(root, dir, async () => {
    const { store, recoveredFromCorruption } =
      await readStoreWithDiagnostics(storePath);
    const incoming: SentinelSessionRecord[] = [];
    const errors: { file: string; reason: string }[] = [];
    const deferredPartialWrites: string[] = [];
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
        if (entry.isSymbolicLink() || !entry.isFile() || !traceExtension.test(entry.name)) {
          continue;
        }
        const fullPath = join(resolved.absolute, entry.name);
        const relKey = relative(root, fullPath).replaceAll("\\", "/");
        let fileData;
        try {
          fileData = await readBoundedFileSafe(root, fullPath, maxFileBytes);
        } catch (err) {
          errors.push({
            file: relKey,
            reason: err instanceof Error ? err.message : "Failed to read file safely.",
          });
          continue;
        }

        // Check contentHash (catches same-size + same-mtime edits reliably!)
        const priorCursor = store.cursors[relKey];
        if (priorCursor && priorCursor.contentHash === fileData.contentHash) {
          unchangedSkipped += 1;
          continue;
        }

        // Gracefully defer partial / in-flight writes without poisoning cursor
        if (looksLikePartialWrite(fileData.text)) {
          deferredPartialWrites.push(relKey);
          continue;
        }

        filesScanned += 1;
        try {
          const { fixture, sourceFormat } = parseTraceOrFixture(
            fileData.text,
            format,
            exhibitId,
          );
          const analysis = analyzeFixtureAnomalies(fixture, {
            ignoreCategories,
            minSeverity,
          });
          const record = createSentinelSessionRecord(analysis, {
            sourceFormat,
            sourceLabel: relKey,
          });
          incoming.push(record);
          store.cursors[relKey] = {
            mtimeMs: fileData.mtimeMs,
            size: fileData.size,
            contentHash: fileData.contentHash,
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
    await writeStore(root, dir, storePath, store);

    return {
      watchedDirs: dirsToScan,
      filesScanned,
      unchangedSkipped,
      deferredPartialWrites,
      recoveredFromCorruption,
      added: merged.added,
      duplicatesSkipped: merged.duplicatesSkipped,
      totalSessions: store.sessions.length,
      flaggedSessions: store.sessions.filter(
        (s) => s.status === "anomalies-detected",
      ).length,
      inconclusiveSessions: store.sessions.filter(
        (s) => s.status === "inconclusive",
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
  });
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
  await withStoreLock(root, dir, async () => {
    const store = await readStore(storePath);
    store.state = "running";
    await writeStore(root, dir, storePath, store);
  });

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
      // Fall back cleanly to bounded polling if fs.watch is unavailable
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
        if (result.deferredPartialWrites.length > 0) {
          // Re-check deferred partial writes on the next cycle
          dirty = true;
        }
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
    await withStoreLock(root, dir, async () => {
      const finalStore = await readStore(storePath);
      if (finalStore.state === "running") {
        finalStore.state = "stopped";
        await writeStore(root, dir, storePath, finalStore);
      }
    });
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
  const { root, dir, storePath } = await sentinelPaths();
  return withStoreLock(root, dir, async () => {
    const store = await readStore(storePath);
    store.state = nextState;
    await writeStore(root, dir, storePath, store);
    return { state: store.state, updatedAt: store.updatedAt };
  });
}

export async function sentinelStatus() {
  const { configPath, storePath } = await sentinelPaths();
  const config = await readConfig(configPath);
  const store = await readStore(storePath);
  const clusters = clusterSentinelAnomalies(store.sessions);
  return {
    configured: config !== null,
    enabled: config?.enabled ?? false,
    state: store.state,
    watchedDirs: config?.watchedDirs ?? [],
    format: config?.format ?? "auto",
    ignoreCategories: config?.ignoreCategories ?? [],
    maxSessions: config?.maxSessions ?? 200,
    totalSessions: store.sessions.length,
    flaggedSessions: store.sessions.filter(
      (s) => s.status === "anomalies-detected",
    ).length,
    inconclusiveSessions: store.sessions.filter(
      (s) => s.status === "inconclusive",
    ).length,
    recurringClusters: clusters.filter((c) => c.affectedSessions >= 2).length,
    totalAnomalies: store.sessions.reduce((sum, s) => sum + s.anomalyCount, 0),
    totalSafetyFindings: store.sessions.reduce(
      (sum, s) => sum + s.safetyCount,
      0,
    ),
    updatedAt: store.updatedAt,
  };
}

export async function sentinelClusters() {
  const { storePath } = await sentinelPaths();
  const store = await readStore(storePath);
  return {
    totalSessions: store.sessions.length,
    clusters: clusterSentinelAnomalies(store.sessions),
  };
}

export async function sentinelDiffSessions(beforeId: string, afterId: string) {
  const { storePath } = await sentinelPaths();
  const store = await readStore(storePath);
  const before = store.sessions.find((s) => s.id === beforeId);
  const after = store.sessions.find((s) => s.id === afterId);
  if (!before || !after) {
    throw new Error("One or both Sentinel session IDs were not found in local history.");
  }
  return compareSentinelSessions(before, after);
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
      `- Sessions: ${safe.totals.sessions} (${safe.totals.flaggedSessions} flagged, ${safe.totals.inconclusiveSessions} inconclusive, ${safe.totals.cleanSessions} clean)`,
      `- Total anomalies: ${safe.totals.anomalies}`,
      `- Total safety findings: ${safe.totals.safetyFindings}`,
      `- Recurring clusters: ${safe.clusters.length}`,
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
  const { root, dir, storePath } = await sentinelPaths();
  return withStoreLock(root, dir, async () => {
    let removedFiles = 0;
    const entries = await readdir(dir, { withFileTypes: true }).catch(
      (err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") return [];
        throw err;
      },
    );
    // Remove primary store, ALL .corrupt.* recovery backups, and any leftover .tmp.* files
    for (const entry of entries) {
      if (
        entry.isFile() &&
        (entry.name === storeFileName ||
          entry.name.startsWith(`${storeFileName}.corrupt.`) ||
          entry.name.startsWith(`${storeFileName}.tmp.`))
      ) {
        await rm(join(dir, entry.name), { force: true });
        removedFiles += 1;
      }
    }
    await rm(storePath, { force: true });
    return { purged: true, removedFiles };
  });
}
