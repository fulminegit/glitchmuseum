import type { Bundle, Fixture } from "glitchmuseum-core";

export interface DiffHandoff {
  before: Fixture;
  after?: Fixture;
  contract?: Bundle;
  sourceLabel?: string;
}

let pending: { key: string; data: DiffHandoff } | undefined;

/**
 * In-memory handoff between Sentinel and Agent Diff so developers can inspect
 * synthesized regressions without re-uploading local trace files.
 * Never persists private trace payloads to localStorage or sessionStorage.
 */
export function setDiffHandoff(data: DiffHandoff) {
  const key = crypto.randomUUID();
  pending = { key, data };
  return key;
}

export function discardDiffHandoff() {
  pending = undefined;
}

export function consumeDiffHandoff(key: unknown): DiffHandoff | undefined {
  const next = pending;
  pending = undefined;
  return next && next.key === key ? next.data : undefined;
}
