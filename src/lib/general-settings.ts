import { cache } from "react";
import { crmNameFromEnv, type CrmConfig } from "@/lib/config";

export type GeneralRow = {
  crmName: string;
  ownerName: string;
  ownerSiteUrl: string | null;
} | null;

export type GeneralSettings = Pick<CrmConfig, "name" | "ownerName" | "ownerSiteUrl" | "calendarName"> & {
  ownerVoiceName: string;
};

type Env = Record<string, string | undefined>;

export function resolveGeneralSettings(row: GeneralRow, env: Env = process.env): GeneralSettings {
  const ownerVoiceName = row?.ownerName.trim() || env.CRM_OWNER_NAME?.trim() || "";
  const savedName = row?.crmName.trim() || "";
  const name = savedName || crmNameFromEnv({ CRM_NAME: env.CRM_NAME, CRM_OWNER_NAME: ownerVoiceName });
  const ownerSiteUrl = !row || row.ownerSiteUrl === null ? env.CRM_OWNER_SITE_URL?.trim() || "" : row.ownerSiteUrl.trim();
  return {
    name,
    ownerName: ownerVoiceName || "the user",
    ownerVoiceName,
    ownerSiteUrl,
    calendarName: `${name} follow-ups`,
  };
}

export const loadGeneralSettings = cache(async (): Promise<GeneralSettings> => {
  try {
    const { db } = await import("@/lib/db");
    const row = await db.appSetting.findUnique({ where: { id: 1 } });
    return resolveGeneralSettings(row);
  } catch {
    return resolveGeneralSettings(null);
  }
});
