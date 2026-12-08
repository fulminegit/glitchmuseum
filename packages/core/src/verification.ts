import type { Event } from "./schema.js";

export function isExplicitPassingVerification(event: Event): boolean {
  if (event.type !== "test_finished" && event.type !== "assertion_result") return false;
  const out = event.output;
  if (!out || typeof out !== "object" || Array.isArray(out)) return false;
  const status = typeof out.status === "string" ? out.status.toLowerCase() : undefined;
  const passing = ["ok", "pass", "passed", "success"];
  const outcome = typeof out.outcome === "string" ? out.outcome.toLowerCase() : undefined;
  if (
    ("passed" in out && out.passed !== true) ||
    ("status" in out && !passing.includes(status ?? "")) ||
    ("exitCode" in out && out.exitCode !== 0) ||
    ("outcome" in out && !passing.includes(outcome ?? "")) ||
    ("success" in out && out.success !== true) ||
    out.skipped === true || out.aborted === true || out.timedOut === true ||
    out.canceled === true || out.cancelled === true || out.isError === true || Boolean(out.error)
  ) return false;
  return out.passed === true || status !== undefined || out.exitCode === 0;
}
