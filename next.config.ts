import type { NextConfig } from "next";
import { rootDiscoveryRewrites } from "./src/lib/root-discovery";

const nextConfig: NextConfig = {
  basePath: "/crm",
  async rewrites() {
    // The proxy matcher is prefixed with basePath, so it never sees these domain-root paths.
    return rootDiscoveryRewrites(process.env.CRM_PUBLIC_URL);
  },
  async redirects() {
    return [
      { source: "/", destination: "/crm", basePath: false, permanent: false },
      { source: "/login", destination: "/crm/login", basePath: false, permanent: false },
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
      allowedOrigins: (process.env.CRM_ALLOWED_ORIGINS ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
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
