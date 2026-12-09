import type { MetadataRoute } from "next";
import { crmBasePath, withBasePath } from "@/lib/config";
import { loadGeneralSettings } from "@/lib/general-settings";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const general = await loadGeneralSettings();
  const base = crmBasePath();
  return {
    name: general.name,
    short_name: "CRM",
    start_url: withBasePath(base, "/today"),
    scope: base || "/",
    display: "standalone",
    background_color: "#F8F3EB",
    theme_color: "#2C5882",
    icons: [
      { src: withBasePath(base, "/icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: withBasePath(base, "/icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
