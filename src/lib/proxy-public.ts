export function skipsCrmSession(path: string, base = ""): boolean {
  const appPath = stripBase(path, base);
  if (appPath.startsWith("/api/cron/")) return true;
  if (
    appPath === "/manifest.webmanifest" ||
    appPath === "/sw.js" ||
    appPath === "/icon.png" ||
    appPath === "/apple-icon.png" ||
    appPath.startsWith("/icon-")
  ) {
    return true;
  }
  return (
    appPath === "/login" ||
    appPath.startsWith("/api/google/callback") ||
    appPath === "/api/mcp" ||
    appPath.startsWith("/api/mcp/") ||
    appPath.startsWith("/.well-known/") ||
    appPath.startsWith("/api/oauth/") ||
    appPath === "/oauth/authorize"
  );
}

function stripBase(path: string, base: string): string {
  if (!base || base === "/") return path;
  const prefix = base.endsWith("/") ? base.slice(0, -1) : base;
  if (path === prefix) return "/";
  if (path.startsWith(`${prefix}/`)) return path.slice(prefix.length) || "/";
  return path;
}
