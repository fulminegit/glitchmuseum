import type { Bundle, Fixture } from "glitchmuseum-core";

export interface DiffHandoff {
  before: Fixture;
  after?: Fixture;
  contract?: Bundle;
  sourceLabel?: string;
}

let pendingDiffHandoff: DiffHandoff | undefined;

/**
 * In-memory handoff between Sentinel and Agent Diff so developers can inspect
 * synthesized regressions without re-uploading local trace files.
 * Never persists private trace payloads to localStorage or sessionStorage.
 */
export function setDiffHandoff(handoff: DiffHandoff | undefined) {
  pendingDiffHandoff = handoff;
}

export function consumeDiffHandoff(): DiffHandoff | undefined {
  const next = pendingDiffHandoff;
  pendingDiffHandoff = undefined;
  return next;
}
