export function databaseHost(value = process.env.DATABASE_URL): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/^['"]|['"]$/g, "");
  try {
    return new URL(trimmed).hostname || null;
  } catch {
    return null;
  }
}

export function isProductionDatabase(host: string | null = databaseHost(), marker = process.env.CRM_PRODUCTION_HOST): boolean {
  const token = marker?.trim();
  return Boolean(token && host?.includes(token));
}

// Vercel sets VERCEL_ENV (production, preview, or development) on every
// deployment. Locally it is unset, unless `vercel env pull` copied it into an
// env file, which is why only "production" and "preview" count as deployed.
export function isDeployedOnVercel(vercelEnv = process.env.VERCEL_ENV): boolean {
  const value = vercelEnv?.trim();
  return value === "production" || value === "preview";
}

export function localWriteBlocked(host: string | null = databaseHost(), vercelEnv = process.env.VERCEL_ENV): boolean {
  return !isDeployedOnVercel(vercelEnv) && isProductionDatabase(host);
}

export const MISSING_PRODUCTION_HOST = "Refusing to write. CRM_PRODUCTION_HOST is missing, so this cannot tell a production database from a dev one.";

// The guard is for local scripts and local dev. A deployed app on Vercel always
// writes to its own database and does not need CRM_PRODUCTION_HOST.
export function assertLocalWriteAllowed(marker = process.env.CRM_PRODUCTION_HOST, vercelEnv = process.env.VERCEL_ENV): string {
  const host = databaseHost() ?? "missing";
  if (isDeployedOnVercel(vercelEnv)) return host;
  console.info(`database host: ${host}`);
  if (!marker?.trim()) throw new Error(MISSING_PRODUCTION_HOST);
  if (isProductionDatabase(host === "missing" ? null : host, marker)) {
    throw new Error("Refusing to write. This database host is production. Use the Neon dev branch.");
  }
  return host;
}
