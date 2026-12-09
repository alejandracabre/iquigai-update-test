import { crmConfig } from "@/lib/config";

export function crmPublicUrl(): string {
  return crmConfig().publicUrl;
}

export function fromPublicSite(forwardedHost: string | null): boolean {
  const host = (forwardedHost ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (!host) return false;
  let publicHost = "";
  try {
    publicHost = new URL(crmPublicUrl()).host;
  } catch {
    return false;
  }
  const bare = publicHost.replace(/^www\./, "");
  const given = host.replace(/^www\./, "");
  return given === bare;
}

export function publicPath(path: string): string {
  if (path === "/") return crmPublicUrl();
  return `${crmPublicUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

export function googleCallbackUrl(): string {
  return `${crmPublicUrl()}/api/google/callback`;
}
