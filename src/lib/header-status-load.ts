import { db } from "@/lib/db";
import { googleIsConfigured } from "@/lib/google-credentials";
import { aiPill, googlePill, type HeaderStatus } from "@/lib/header-status";

export async function loadHeaderStatus(): Promise<HeaderStatus> {
  try {
    const [connections, token, sync, configured] = await Promise.all([
      db.mcpConnection.findMany({ select: { lastUsedAt: true, revokedAt: true, expiresAt: true } }),
      db.googleToken.findUnique({ where: { id: 1 }, select: { id: true } }),
      db.syncState.findUnique({ where: { id: 1 }, select: { lastGoogleCheckError: true } }),
      googleIsConfigured(),
    ]);
    return {
      ai: aiPill(connections),
      google: googlePill({ configured, connected: token !== null, broken: Boolean(sync?.lastGoogleCheckError) }),
    };
  } catch {
    return { ai: "not_connected", google: "optional" };
  }
}
