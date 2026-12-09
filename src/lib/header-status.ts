// Pure rules for the two status pills in the header. The loader that reads the
// database lives in header-status-load.ts so this file stays easy to test.

export type AiPill = "connected" | "not_connected";
export type GooglePill = "optional" | "connected" | "disconnected";
export type HeaderStatus = { ai: AiPill; google: GooglePill };

export const AI_RECENT_DAYS = 30;

type ConnectionUse = { lastUsedAt: Date | null; revokedAt: Date | null; expiresAt: Date };

// Green when a live connection was used in the last 30 days.
export function aiPill(connections: ConnectionUse[], now = new Date()): AiPill {
  const since = now.getTime() - AI_RECENT_DAYS * 86_400_000;
  const used = connections.some(
    (item) => !item.revokedAt && item.expiresAt.getTime() > now.getTime() && item.lastUsedAt !== null && item.lastUsedAt.getTime() >= since,
  );
  return used ? "connected" : "not_connected";
}

// Gray when Google is not set up, green when it works, red only when it is set
// up and broken (never connected, or Google refused the saved tokens).
export function googlePill(input: { configured: boolean; connected: boolean; broken: boolean }): GooglePill {
  if (!input.configured) return "optional";
  if (!input.connected || input.broken) return "disconnected";
  return "connected";
}

export const AI_PILL_LABEL: Record<AiPill, string> = {
  connected: "AI connected",
  not_connected: "AI not connected",
};

export const GOOGLE_PILL_LABEL: Record<GooglePill, string> = {
  optional: "Google optional",
  connected: "Google connected",
  disconnected: "Google disconnected",
};
