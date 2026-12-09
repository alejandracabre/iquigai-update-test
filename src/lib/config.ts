import { anthropicApiKey } from "@/lib/anthropic-key";
import { databaseHost, previewReadOnly } from "@/lib/database-host";
import type { HeaderStatus } from "@/lib/header-status";
import { CRM_BASE_PATH, resolveAllowedOrigins, resolvePublicAddress, type PublicAddressSource } from "@/lib/public-address";

export type CrmConfig = {
  name: string;
  publicUrl: string;
  publicUrlSource: PublicAddressSource;
  ownerName: string;
  ownerSiteUrl: string;
  allowedOrigins: string[];
  fractionalLabel: string;
  calendarName: string;
  productionHost: string;
};

type Env = Record<string, string | undefined>;

export const DEFAULT_CRM_NAME = "Iquigai CRM";

export function crmNameFromEnv(env: Env = process.env): string {
  const named = env.CRM_NAME?.trim();
  if (named) return named;
  const owner = env.CRM_OWNER_NAME?.trim();
  if (owner) return `${owner} CRM`;
  return DEFAULT_CRM_NAME;
}

export function crmConfig(env: Env = process.env): CrmConfig {
  const name = crmNameFromEnv(env);
  const address = resolvePublicAddress(env);
  const publicUrl = address.url;
  const ownerName = env.CRM_OWNER_NAME?.trim() || "the user";
  const ownerSiteUrl = env.CRM_OWNER_SITE_URL?.trim() || "";
  const allowedOrigins = resolveAllowedOrigins(env);
  const fractionalLabel = env.CRM_PIPELINE_FRACTIONAL?.trim() || "Freelance & consulting";
  return {
    name,
    publicUrl,
    publicUrlSource: address.source,
    ownerName,
    ownerSiteUrl,
    allowedOrigins,
    fractionalLabel,
    calendarName: `${name} follow-ups`,
    productionHost: env.CRM_PRODUCTION_HOST?.trim() || "",
  };
}

export type PublicCrmConfig = Pick<CrmConfig, "name" | "ownerSiteUrl" | "fractionalLabel" | "calendarName"> & {
  hasAiKey: boolean;
  jobLabel: string;
  secondPipeline: boolean;
  status: HeaderStatus;
  readOnly: boolean;
};

export function publicCrmConfig(env: Env = process.env): PublicCrmConfig {
  const config = crmConfig(env);
  return {
    name: config.name,
    ownerSiteUrl: config.ownerSiteUrl,
    fractionalLabel: config.fractionalLabel,
    calendarName: config.calendarName,
    hasAiKey: Boolean(anthropicApiKey(env.ANTHROPIC_API_KEY)),
    jobLabel: "Job search",
    secondPipeline: true,
    status: { ai: "not_connected", google: "optional" },
    readOnly: previewReadOnly(databaseHost(env.DATABASE_URL), env.CRM_PRODUCTION_HOST, env.VERCEL_ENV),
  };
}

declare global {
  interface Window {
    __CRM_CONFIG__?: PublicCrmConfig;
  }
}

export function crmBrand(): PublicCrmConfig {
  if (typeof window !== "undefined" && window.__CRM_CONFIG__) return window.__CRM_CONFIG__;
  return publicCrmConfig();
}

export function crmBasePath(env: Env = process.env): string {
  const url = crmConfig(env).publicUrl;
  if (!url) return CRM_BASE_PATH;
  try {
    const path = new URL(url).pathname.replace(/\/$/, "");
    return path === "/" ? "" : path;
  } catch {
    return "";
  }
}

export function withBasePath(base: string, path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  if (!base || base === "/") return suffix;
  return `${base.replace(/\/$/, "")}${suffix}`;
}

export function ownerLabel(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function originAllowed(hostname: string, origins = crmConfig().allowedOrigins): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (origins.includes(host)) return true;
  const vercel = origins.find((origin) => origin.endsWith(".vercel.app"));
  if (!vercel) return false;
  const project = vercel.slice(0, -".vercel.app".length);
  return host === vercel || (host.startsWith(`${project}-`) && host.endsWith(".vercel.app"));
}
