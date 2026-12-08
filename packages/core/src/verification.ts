import type { Event } from "./schema.js";

export function isExplicitPassingVerification(event: Event): boolean {
  if (event.type !== "test_finished" && event.type !== "assertion_result") return false;
  const out = event.output;
  if (!out || typeof out !== "object" || Array.isArray(out)) return false;
  const status = typeof out.status === "string" ? out.status.toLowerCase() : undefined;
  if (
    ("passed" in out && out.passed !== true) ||
    ("status" in out && !["ok", "pass", "passed", "success"].includes(status ?? "")) ||
    ("exitCode" in out && out.exitCode !== 0) ||
    out.skipped === true || out.aborted === true || out.isError === true ||
    out.outcome === "error" || out.outcome === "failed" || Boolean(out.error)
  ) return false;
  return out.passed === true || status !== undefined || out.exitCode === 0;
}
