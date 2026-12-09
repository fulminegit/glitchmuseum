import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, realpath, rename, rm } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

export function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

/**
 * Walks every path component from `root` to `targetPath` using `lstat` so
 * intermediate symlink/junction swaps are caught even on platforms where
 * O_NOFOLLOW is unavailable (Windows) or only protects the final component.
 */
export async function assertNoSymlinkAncestors(
  root: string,
  targetPath: string,
): Promise<void> {
  if (!within(root, targetPath) || relative(root, targetPath).includes(":")) {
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

/**
 * Race-resistant bounded file read:
 * walks every ancestor segment via lstat, rejects symlinks/junctions (plus O_NOFOLLOW on POSIX),
 * verifies inode/device identity on the open handle, checks fstat size, detects concurrent growth,
 * and returns raw SHA-256 content hash.
 */
export async function readBoundedFileSafe(
  root: string,
  fullPath: string,
  limit: number,
): Promise<{ text: string; size: number; mtimeMs: number; contentHash: string }> {
  await assertNoSymlinkAncestors(root, fullPath);
  const entryStat = await lstat(fullPath);
  if (entryStat.isSymbolicLink() || !entryStat.isFile() || entryStat.nlink !== 1) {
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
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) {
      throw new Error(`Expected a regular, single-link file no larger than ${limit / (1024 * 1024)} MiB.`);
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
    if (offset !== stat.size) {
      throw new Error("Trace file changed concurrently during read.");
    }
    const final = await handle.stat();
    if (final.mtimeMs !== stat.mtimeMs || final.size !== stat.size || final.nlink !== 1) {
      throw new Error("File changed during the read.");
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

export async function readWorkspaceText(path: string, limit: number): Promise<string> {
  const root = await realpath(process.cwd());
  return (await readBoundedFileSafe(root, path, limit)).text;
}

export async function writeAtomic(
  root: string,
  dir: string,
  targetPath: string,
  content: string,
) {
  await assertNoSymlinkAncestors(root, dir);
  await mkdir(dir, { recursive: true });
  await assertNoSymlinkAncestors(root, targetPath);
  const tempPath = targetPath + ".tmp." + randomUUID();
  const handle = await open(tempPath, "wx", 0o600);
  try {
    try {
      await handle.writeFile(content, "utf8");
    } finally {
      await handle.close();
    }
    await assertNoSymlinkAncestors(root, dir);
    await rename(tempPath, targetPath);
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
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
    return code !== "ESRCH";
  }
}

async function readLockOwner(
  lockPath: string,
): Promise<{ pid?: number; nonce?: string; startedAt?: number } | null> {
  try {
    const raw = await readWorkspaceText(lockPath, 1024);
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

function openExclusiveLock(path: string) {
  return open(path, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
    // Windows can return EPERM while the previous lock is pending deletion.
    if (process.platform === "win32" && error.code === "EPERM") return null;
    throw error;
  });
}

export async function withStoreLock<T>(
  root: string,
  dir: string,
  fn: () => Promise<T>,
  lockName = "sentinel.lock",
): Promise<T> {
  await assertNoSymlinkAncestors(root, dir);
  await mkdir(dir, { recursive: true });
  const lockPath = join(dir, lockName);
  const myNonce = randomUUID();
  let acquired = false;
  let activeHolderPid: number | undefined;

  for (let attempt = 0; attempt < 25; attempt++) {
    try {
      const handle = await openExclusiveLock(lockPath);
      if (handle) {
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
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw err;
      const owner = await readLockOwner(lockPath);
      if (owner?.pid && isPidAlive(owner.pid)) {
        activeHolderPid = owner.pid;
      } else {
        // Only one contender may retire a dead owner. Re-read under this
        // separate lock so a second waiter cannot unlink a successor.
        const recoveryPath = lockPath + ".recovery";
        const recovery = await openExclusiveLock(recoveryPath).catch((e: NodeJS.ErrnoException) => {
          if (e.code === "EEXIST") return null;
          throw e;
        });
        if (recovery) {
          try {
            const current = await readLockOwner(lockPath);
            const stat = await lstat(lockPath).catch((e: NodeJS.ErrnoException) => {
              if (e.code === "ENOENT") return null;
              throw e;
            });
            if (stat?.isFile() && stat.nlink === 1 && current?.pid && !isPidAlive(current.pid)) {
              await rm(lockPath);
            }
          } finally {
            await recovery.close();
            await rm(recoveryPath);
          }
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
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
