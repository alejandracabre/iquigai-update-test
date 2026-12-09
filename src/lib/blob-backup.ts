import { del, list, put } from "@vercel/blob";
import { backupsToDrop } from "@/lib/zip-store";

export type BackupUploadPlan =
  | { ready: false; reason: string }
  | { ready: true; access: "private"; token?: string; storeId?: string };

export function backupUploadPlan(env: NodeJS.ProcessEnv | { BLOB_READ_WRITE_TOKEN?: string; BLOB_STORE_ID?: string } = process.env): BackupUploadPlan {
  const source = env as { BLOB_READ_WRITE_TOKEN?: string; BLOB_STORE_ID?: string };
  const token = source.BLOB_READ_WRITE_TOKEN?.trim() || undefined;
  const storeId = source.BLOB_STORE_ID?.trim() || undefined;
  if (!storeId && !token) return { ready: false, reason: "Weekly backup needs a Vercel Blob store." };
  return {
    ready: true,
    access: "private",
    ...(token ? { token } : {}),
    ...(storeId ? { storeId } : {}),
  };
}

export async function storeWeeklyBackup(bytes: Uint8Array, now = new Date()): Promise<{ stored: boolean; dropped: number; reason?: string }> {
  const plan = backupUploadPlan();
  if (!plan.ready) return { stored: false, dropped: 0, reason: plan.reason };
  const auth = {
    ...(plan.token ? { token: plan.token } : {}),
    ...(plan.storeId ? { storeId: plan.storeId } : {}),
  };
  const stamp = now.toISOString().slice(0, 10);
  await put(`backups/crm-${stamp}.zip`, Buffer.from(bytes), {
    access: plan.access,
    ...auth,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/zip",
  });
  const found = await list({ prefix: "backups/crm-", ...auth, limit: 100 });
  const drop = backupsToDrop(found.blobs.map((blob) => ({ pathname: blob.pathname, uploadedAt: blob.uploadedAt.toISOString() })));
  const urls = found.blobs.filter((blob) => drop.includes(blob.pathname)).map((blob) => blob.url);
  if (urls.length) await del(urls, { ...auth });
  return { stored: true, dropped: urls.length };
}
