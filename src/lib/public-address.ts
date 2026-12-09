// Works out the public address of the CRM. No imports, so next.config.ts can
// use it at build time.
//
// Order:
// 1. CRM_PUBLIC_URL, when set (a custom domain).
// 2. On Vercel, "https://" + VERCEL_PROJECT_PRODUCTION_URL + "/crm".
// 3. Off Vercel, http://localhost:3000/crm for local work.
// On Vercel with neither value, the address is missing and Settings says what to set.

type Env = Record<string, string | undefined>;

export const LOCAL_PUBLIC_URL = "http://localhost:3000/crm";
export const CRM_BASE_PATH = "/crm";

export type PublicAddressSource = "env" | "vercel" | "local" | "missing";

export type PublicAddress = {
  url: string;
  source: PublicAddressSource;
};

export function onVercel(env: Env = process.env): boolean {
  return env.VERCEL === "1" || Boolean(env.VERCEL_ENV?.trim());
}

export function vercelProductionHost(env: Env = process.env): string {
  const raw = env.VERCEL_PROJECT_PRODUCTION_URL?.trim().toLowerCase() ?? "";
  return raw.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

export function resolvePublicAddress(env: Env = process.env): PublicAddress {
  const explicit = env.CRM_PUBLIC_URL?.trim();
  if (explicit) return { url: explicit.replace(/\/$/, ""), source: "env" };
  const host = vercelProductionHost(env);
  if (host) return { url: `https://${host}${CRM_BASE_PATH}`, source: "vercel" };
  if (onVercel(env)) return { url: "", source: "missing" };
  return { url: LOCAL_PUBLIC_URL, source: "local" };
}

export function resolveAllowedOrigins(env: Env = process.env): string[] {
  const explicit = (env.CRM_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (explicit.length) return explicit;
  const address = resolvePublicAddress(env);
  if (address.source === "local" || address.source === "missing") return [];
  const hosts = [hostOf(address.url), vercelProductionHost(env)].filter(Boolean);
  return [...new Set(hosts)];
}

function hostOf(value: string): string {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return "";
  }
}
