import type { NextConfig } from "next";
import { resolveAllowedOrigins, resolvePublicAddress } from "./src/lib/public-address";
import { rootDiscoveryRewrites } from "./src/lib/root-discovery";

const nextConfig: NextConfig = {
  basePath: "/crm",
  async rewrites() {
    // The proxy matcher is prefixed with basePath, so it never sees these domain-root paths.
    // Built at build time from CRM_PUBLIC_URL, or the Vercel production address when it is empty.
    return rootDiscoveryRewrites(resolvePublicAddress().url);
  },
  async redirects() {
    return [
      { source: "/", destination: "/crm", basePath: false, permanent: false },
      { source: "/login", destination: "/crm/login", basePath: false, permanent: false },
      // People was renamed Contacts. Old links keep working.
      { source: "/people", destination: "/contacts", permanent: false },
      { source: "/people/:id", destination: "/contacts/:id", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  experimental: {
    serverActions: {
      allowedOrigins: resolveAllowedOrigins(),
    },
  },
  serverExternalPackages: ["@prisma/adapter-neon", "@neondatabase/serverless", "ws"],
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
