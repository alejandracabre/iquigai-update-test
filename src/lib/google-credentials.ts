import { db } from "@/lib/db";
import { envGoogleCredentials, type GoogleCredentials } from "@/lib/google-client-rules";
import { openSeal } from "@/lib/seal";

type Env = Record<string, string | undefined>;

export type { GoogleCredentials };

export async function googleCredentials(env: Env = process.env): Promise<GoogleCredentials | null> {
  const secret = env.APP_SECRET;
  if (!secret) return null;
  const fromEnv = envGoogleCredentials(env);
  if (fromEnv) return fromEnv;
  try {
    const row = await db.googleClient.findUnique({ where: { id: 1 } });
    if (!row) return null;
    return { clientId: openSeal(row.clientId, secret), clientSecret: openSeal(row.clientSecret, secret), source: "settings" };
  } catch {
    return null;
  }
}

export async function googleIsConfigured(): Promise<boolean> {
  return (await googleCredentials()) !== null;
}
