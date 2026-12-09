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

// Vercel sets VERCEL_ENV to "production" only on production deployments.
// Previews and local work (including a `vercel env pull` file, which says
// "development") keep the full guard.
export function isVercelProduction(vercelEnv = process.env.VERCEL_ENV): boolean {
  return vercelEnv?.trim() === "production";
}

export function localWriteBlocked(host: string | null = databaseHost(), vercel = process.env.VERCEL): boolean {
  return vercel !== "1" && isProductionDatabase(host);
}

export function isVercelPreview(vercelEnv = process.env.VERCEL_ENV): boolean {
  return vercelEnv?.trim() === "preview";
}

export const PREVIEW_READ_ONLY = "Preview: read only. This preview uses your live data, so saving is turned off.";

export class PreviewReadOnlyError extends Error {
  constructor() {
    super(PREVIEW_READ_ONLY);
    this.name = "PreviewReadOnlyError";
  }
}

// A Vercel preview is read only when it uses the production database, or when
// CRM_PRODUCTION_HOST is missing and it cannot tell. Production and local
// work are never affected by this rule.
export function previewReadOnly(
  host: string | null = databaseHost(),
  marker = process.env.CRM_PRODUCTION_HOST,
  vercelEnv = process.env.VERCEL_ENV,
): boolean {
  if (!isVercelPreview(vercelEnv)) return false;
  if (!marker?.trim()) return true;
  return isProductionDatabase(host, marker);
}

const WRITE_OPERATIONS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
  "$executeRaw",
  "$executeRawUnsafe",
]);

export function isWriteOperation(operation: string): boolean {
  return WRITE_OPERATIONS.has(operation);
}

export function assertPreviewWritable(): void {
  if (previewReadOnly()) throw new PreviewReadOnlyError();
}

// Background writes (last used times, logs) are skipped quietly on a read-only
// preview, so reading keeps working.
export async function backgroundWrite<T>(write: () => Promise<T>): Promise<T | null> {
  if (previewReadOnly()) return null;
  return write();
}

export const MISSING_PRODUCTION_HOST = "Refusing to write. CRM_PRODUCTION_HOST is missing, so this cannot tell a production database from a dev one.";

// A production deploy on Vercel always writes to its own database and does not
// need CRM_PRODUCTION_HOST. A preview on the production host, or without the
// marker, is read only. Locally a write needs the marker and is refused on the
// production host.
export function assertLocalWriteAllowed(
  marker = process.env.CRM_PRODUCTION_HOST,
  vercelEnv = process.env.VERCEL_ENV,
  vercel = process.env.VERCEL,
): string {
  const host = databaseHost() ?? "missing";
  if (isVercelProduction(vercelEnv)) return host;
  if (previewReadOnly(host === "missing" ? null : host, marker, vercelEnv)) throw new PreviewReadOnlyError();
  console.info(`database host: ${host}`);
  if (!marker?.trim()) throw new Error(MISSING_PRODUCTION_HOST);
  if (vercel !== "1" && isProductionDatabase(host === "missing" ? null : host, marker)) {
    throw new Error("Refusing to write. This database host is production. Use the Neon dev branch.");
  }
  return host;
}
