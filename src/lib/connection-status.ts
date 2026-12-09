export type Tone = "ok" | "warn" | "bad";
export type AttemptSource = "check" | "sync" | "legacy" | "none";

export type StoredAttempts = {
  syncAt: number | null;
  syncError: string | null;
  syncErrorAt: number | null;
  checkAt: number | null;
  checkError: string | null;
};

type Attempt = { at: number; error: string | null; source: AttemptSource };

export function connectionRow(input: {
  connected: boolean;
  configured: boolean;
  offline: Tone;
  missingPermission: boolean;
  idle: Tone;
  attempts: StoredAttempts;
}): { tone: Tone; error: string | null; source: AttemptSource } {
  if (!input.configured) return { tone: "bad", error: null, source: "none" };
  if (!input.connected) return { tone: input.offline, error: null, source: "none" };
  const latest = newest(input.attempts);
  if (latest) {
    return latest.error
      ? { tone: "bad", error: latest.error, source: latest.source }
      : { tone: "ok", error: null, source: latest.source };
  }
  if (input.attempts.syncError) return { tone: "bad", error: input.attempts.syncError, source: "legacy" };
  if (input.missingPermission) return { tone: "warn", error: null, source: "none" };
  return { tone: input.idle, error: null, source: "none" };
}

function newest(attempts: StoredAttempts): Attempt | null {
  const found: Attempt[] = [];
  if (attempts.checkAt) found.push({ at: attempts.checkAt, error: attempts.checkError, source: "check" });
  if (attempts.syncError && attempts.syncErrorAt) found.push({ at: attempts.syncErrorAt, error: attempts.syncError, source: "sync" });
  if (attempts.syncAt && !attempts.syncError) found.push({ at: attempts.syncAt, error: null, source: "sync" });
  return found.sort((left, right) => right.at - left.at)[0] ?? null;
}
