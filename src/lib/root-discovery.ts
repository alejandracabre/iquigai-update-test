export type RootDiscoveryRewrite = {
  source: string;
  destination: string;
  basePath: false;
};

export function rootDiscoveryPaths(base = "/crm"): string[] {
  const prefix = normalizeBase(base);
  if (!prefix) return [];
  const inserted = prefix.slice(1);
  return [
    `/.well-known/oauth-authorization-server/${inserted}`,
    `/.well-known/oauth-protected-resource/${inserted}/api/mcp`,
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-protected-resource",
  ];
}

export function rootDiscoveryTarget(path: string, base = "/crm"): string | null {
  const prefix = normalizeBase(base);
  if (!prefix) return null;
  const inserted = prefix.slice(1);
  if (path === `/.well-known/oauth-authorization-server/${inserted}` || path === "/.well-known/oauth-authorization-server") {
    return `${prefix}/.well-known/oauth-authorization-server`;
  }
  if (path === `/.well-known/oauth-protected-resource/${inserted}/api/mcp` || path === "/.well-known/oauth-protected-resource") {
    return `${prefix}/.well-known/oauth-protected-resource`;
  }
  return null;
}

export function rootDiscoveryRewrites(publicUrl: string | undefined): RootDiscoveryRewrite[] {
  const trimmed = publicUrl?.trim() ?? "";
  if (!trimmed) return [];
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return [];
  }
  const prefix = normalizeBase(url.pathname);
  if (!prefix) return [];
  const sources = new Set(rootDiscoveryPaths(prefix));
  const rules: RootDiscoveryRewrite[] = [];
  for (const source of sources) {
    const target = rootDiscoveryTarget(source, prefix);
    if (!target || target === source || sources.has(target)) continue;
    rules.push({
      source,
      destination: `${url.origin}${target}`,
      basePath: false,
    });
  }
  return rules;
}

function normalizeBase(base: string): string {
  const trimmed = base.trim().replace(/\/$/, "");
  if (!trimmed || trimmed === "/") return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}
