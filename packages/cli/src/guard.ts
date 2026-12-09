import { assertNoSymlinkAncestors, readWorkspaceText, writeAtomic, withStoreLock } from "./workspace-fs.js";
import { access, realpath } from "node:fs/promises";
import { join, relative } from "node:path";
import {
  compareGuardBaselines,
  evaluateGuardBaseline,
  fingerprintBundle,
  importUniversalTrace,
  maxJsonBytes,
  parseJson,
  summarizeGuardBaselineDiff,
  summarizeGuardReport,
  validateBundle,
  validateFixture,
  type Bundle,
  type Fixture,
  type GuardRunRecord,
} from "glitchmuseum-core";
import { readLocalJson, readLocalTrace } from "./files.js";

export interface GuardBaselineEntry {
  exhibitId: string;
  revision: number;
  fingerprint: string;
  contractPath: string;
  addedAt: string;
}

export interface GuardConfig {
  version: "1.0.0";
  contracts: GuardBaselineEntry[];
  maxHistory: number;
}

export interface GuardHistory {
  version: "1.0.0";
  runs: GuardRunRecord[];
}

const gmDirName = ".glitchmuseum";
const guardConfigName = "guard.json";
const guardHistoryName = "guard-history.json";
const contractsSubdir = "contracts";

async function guardPaths() {
  const root = await realpath(process.cwd());
  const dir = join(root, gmDirName);
  await assertNoSymlinkAncestors(root, join(dir, contractsSubdir));
  return {
    root,
    dir,
    contractsDir: join(dir, contractsSubdir),
    configPath: join(dir, guardConfigName),
    historyPath: join(dir, guardHistoryName),
  };
}

function validateGuardConfig(parsed: unknown, label: string): GuardConfig {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid GlitchGuard baseline config (${label}): expected JSON object.`);
  }
  const obj = parsed as Partial<GuardConfig>;
  if (obj.version !== "1.0.0") {
    throw new Error(
      `Unsupported GlitchGuard baseline version in ${label}: expected "1.0.0".`,
    );
  }
  if (!Array.isArray(obj.contracts)) {
    throw new Error(`Invalid GlitchGuard baseline config (${label}): missing contracts array.`);
  }
  const seenIds = new Set<string>();
  const seenFingerprints = new Set<string>();
  const normalized: GuardBaselineEntry[] = [];
  for (const item of obj.contracts) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`Corrupted contract entry in GlitchGuard baseline (${label}).`);
    }
    const entry = item as Partial<GuardBaselineEntry>;
    if (
      typeof entry.exhibitId !== "string" ||
      !/^GM-[0-9]{3,8}$/.test(entry.exhibitId)
    ) {
      throw new Error(`Invalid exhibitId in GlitchGuard baseline (${label}).`);
    }
    if (
      typeof entry.fingerprint !== "string" ||
      !/^sha256:[0-9a-f]{64}$/.test(entry.fingerprint)
    ) {
      throw new Error(
        `Invalid SHA-256 fingerprint for ${entry.exhibitId} in GlitchGuard baseline (${label}).`,
      );
    }
    if (
      typeof entry.contractPath !== "string" ||
      !entry.contractPath.startsWith(`${gmDirName}/${contractsSubdir}/`) ||
      entry.contractPath.includes("..")
    ) {
      throw new Error(
        `Contract path for ${entry.exhibitId} in ${label} must stay inside ${gmDirName}/${contractsSubdir}/.`,
      );
    }
    if (seenIds.has(entry.exhibitId)) {
      throw new Error(
        `Duplicate exhibitId "${entry.exhibitId}" in GlitchGuard baseline (${label}).`,
      );
    }
    if (seenFingerprints.has(entry.fingerprint)) {
      throw new Error(
        `Duplicate contract fingerprint in GlitchGuard baseline (${label}).`,
      );
    }
    if (!Number.isSafeInteger(entry.revision) || (entry.revision ?? 0) < 1) throw new Error("Invalid baseline revision.");
    seenIds.add(entry.exhibitId);
    seenFingerprints.add(entry.fingerprint);
    normalized.push({
      exhibitId: entry.exhibitId,
      revision:
        typeof entry.revision === "number" && entry.revision >= 1
          ? Math.floor(entry.revision)
          : 1,
      fingerprint: entry.fingerprint,
      contractPath: entry.contractPath,
      addedAt:
        typeof entry.addedAt === "string"
          ? entry.addedAt
          : new Date().toISOString(),
    });
  }
  return {
    version: "1.0.0",
    contracts: normalized,
    maxHistory:
      typeof obj.maxHistory === "number" && obj.maxHistory > 0
        ? Math.min(200, Math.floor(obj.maxHistory))
        : 100,
  };
}

async function readGuardConfig(configPath: string): Promise<GuardConfig | null> {
  let raw: string;
  try {
    raw = await readWorkspaceText(configPath, maxJsonBytes);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  const parsed = parseJson(raw);
  return validateGuardConfig(parsed, ".glitchmuseum/guard.json");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function readGuardHistory(historyPath: string): Promise<GuardHistory> {
  try {
    const raw = await readWorkspaceText(historyPath, 4 * maxJsonBytes);
    const parsed = parseJson(raw, 4 * maxJsonBytes) as Partial<GuardHistory>;
    return {
      version: "1.0.0",
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    };
  } catch {
    return { version: "1.0.0", runs: [] };
  }
}

async function initialize(
  starterBundles: readonly Bundle[],
  options: { dryRun?: boolean | undefined; force?: boolean | undefined },
) {
  const { root, dir, contractsDir, configPath } = await guardPaths();
  if (!options.force && (await exists(configPath))) {
    throw new Error(
      "GlitchGuard baseline already exists (.glitchmuseum/guard.json). Pass --force to overwrite.",
    );
  }
  const gm001 =
    starterBundles.find((b) => b.exhibit.id === "GM-001") ?? starterBundles[0];
  if (!gm001) throw new Error("Bundled catalog is empty.");

  const fp = gm001.exhibit.fingerprint ?? fingerprintBundle(gm001);
  const contractRel = `${gmDirName}/${contractsSubdir}/${gm001.exhibit.id}.json`;
  const config: GuardConfig = {
    version: "1.0.0",
    maxHistory: 100,
    contracts: [
      {
        exhibitId: gm001.exhibit.id,
        revision: gm001.exhibit.revision,
        fingerprint: fp,
        contractPath: contractRel,
        addedAt: new Date().toISOString(),
      },
    ],
  };

  if (!options.dryRun) {

    await writeAtomic(
      root,
      contractsDir,
      join(contractsDir, `${gm001.exhibit.id}.json`),
      JSON.stringify(gm001, null, 2) + "\n",
    );
    await writeAtomic(root, dir, configPath, JSON.stringify(config, null, 2) + "\n");
  }

  return {
    dryRun: Boolean(options.dryRun),
    configPath: relative(root, configPath).replaceAll("\\", "/"),
    contracts: config.contracts.length,
  };
}

async function addContract(bundleArg: string) {
  const { root, dir, contractsDir, configPath } = await guardPaths();
  const raw = await readLocalJson(bundleArg);
  const bundle = validateBundle(raw);
  const fp = bundle.exhibit.fingerprint ?? fingerprintBundle(bundle);
  const existingConfig = (await readGuardConfig(configPath)) ?? {
    version: "1.0.0" as const,
    contracts: [],
    maxHistory: 100,
  };

  const fileName = `${bundle.exhibit.id}-${fp.slice(7, 15)}.json`;
  const contractRel = `${gmDirName}/${contractsSubdir}/${fileName}`;

  await writeAtomic(
      root,
    contractsDir,
    join(contractsDir, fileName),
    JSON.stringify(bundle, null, 2) + "\n",
  );

  const withoutDuplicate = existingConfig.contracts.filter(
    (entry) =>
      entry.fingerprint !== fp && entry.exhibitId !== bundle.exhibit.id,
  );
  withoutDuplicate.push({
    exhibitId: bundle.exhibit.id,
    revision: bundle.exhibit.revision,
    fingerprint: fp,
    contractPath: contractRel,
    addedAt: new Date().toISOString(),
  });
  existingConfig.contracts = withoutDuplicate;
  await writeAtomic(
      root,
    dir,
    configPath,
    JSON.stringify(existingConfig, null, 2) + "\n",
  );

  return {
    exhibitId: bundle.exhibit.id,
    fingerprint: fp,
    contractPath: contractRel,
    totalBaselineContracts: existingConfig.contracts.length,
    configPath: relative(root, configPath).replaceAll("\\", "/"),
  };
}

async function check(
  inputArg: string,
  options: { format?: string | undefined; record?: boolean | undefined },
) {
  const { root, dir, configPath, historyPath } = await guardPaths();
  const config = await readGuardConfig(configPath);
  if (!config || !config.contracts.length) {
    throw new Error(
      "No GlitchGuard baseline configured. Run `glitchmuseum guard init` or `glitchmuseum guard add <bundle.json>`.",
    );
  }

  const bundles: Bundle[] = [];
  for (const entry of config.contracts) {
    const rawBundle = await readLocalJson(entry.contractPath);
    const validated = validateBundle(rawBundle);
    const actualFp = validated.exhibit.fingerprint ?? fingerprintBundle(validated);
    if (actualFp !== entry.fingerprint || validated.exhibit.id !== entry.exhibitId || validated.exhibit.revision !== entry.revision) {
      throw new Error(
        `Baseline contract integrity mismatch for ${entry.exhibitId}. Re-add the updated contract explicitly.`,
      );
    }
    bundles.push(validated);
  }

  // Accept either a GlitchSpec Fixture JSON or any Universal Trace format
  const rawText = await readLocalTrace(inputArg);
  let parsed: unknown;
  try {
    parsed = parseJson(rawText);
  } catch {
    // JSONL is handled by the importer below.
  }
  const fixtureInput = parsed !== null && typeof parsed === "object" &&
    ("schemaVersion" in parsed || "exhibitId" in parsed);
  const observedFixture: Fixture = fixtureInput
    ? validateFixture(parsed)
    : importUniversalTrace(rawText, bundles[0]!.exhibit.id, options.format ?? "auto").fixture;

  const history = await readGuardHistory(historyPath);
  const result = evaluateGuardBaseline(bundles, observedFixture, history.runs);

  if (options.record !== false) {
    const nextRuns = [...history.runs, result.run];
    history.runs =
      nextRuns.length > config.maxHistory
        ? nextRuns.slice(nextRuns.length - config.maxHistory)
        : nextRuns;
    await writeAtomic(
      root,
      dir,
      historyPath,
      JSON.stringify(history, null, 2) + "\n",
    );
  }

  return {
    result,
    safeReport: summarizeGuardReport(result),
  };
}

export async function guardVerifyBaseline(
  trustedConfigArg: string,
  proposedConfigArg: string,
) {
  const [trustedRaw, proposedRaw] = await Promise.all([
    readLocalJson(trustedConfigArg),
    readLocalJson(proposedConfigArg),
  ]);
  const trusted = validateGuardConfig(trustedRaw, trustedConfigArg);
  const proposed = validateGuardConfig(proposedRaw, proposedConfigArg);
  const diff = compareGuardBaselines(trusted.contracts, proposed.contracts);
  return {
    diff,
    safeReport: summarizeGuardBaselineDiff(diff),
  };
}

export async function guardHistorySummary() {
  const { configPath, historyPath } = await guardPaths();
  const config = await readGuardConfig(configPath);
  const history = await readGuardHistory(historyPath);
  return {
    configured: config !== null,
    baselineContracts: config?.contracts.length ?? 0,
    totalRuns: history.runs.length,
    latestRun: history.runs[history.runs.length - 1] ?? null,
    runs: history.runs.slice(-20),
  };
}


async function withGuardLock<T>(fn: () => Promise<T>): Promise<T> {
  const { root, dir } = await guardPaths();
  return withStoreLock(root, dir, fn, "guard.lock");
}

export function guardInit(...args: Parameters<typeof initialize>) {
  return args[1].dryRun ? initialize(...args) : withGuardLock(() => initialize(...args));
}

export function guardAddContract(bundleArg: string) {
  return withGuardLock(() => addContract(bundleArg));
}

export function guardCheck(...args: Parameters<typeof check>) {
  return args[1].record === false ? check(...args) : withGuardLock(() => check(...args));
}
