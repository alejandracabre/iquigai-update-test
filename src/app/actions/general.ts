"use server";

import { revalidatePath } from "next/cache";
import { assertLocalWriteAllowed } from "@/lib/database-host";
import { db } from "@/lib/db";

function refresh() {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/today");
  revalidatePath("/inbox");
  revalidatePath("/performance");
  revalidatePath("/settings");
  revalidatePath("/login");
}

function cleanText(value: string, label: string): string {
  const name = value.replace(/\s+/g, " ").trim();
  if (name.includes("—")) throw new Error("Use a hyphen, not an em dash.");
  if (name.length > 60) throw new Error(`Keep the ${label} to 60 characters.`);
  return name;
}

function cleanWebsite(value: string): string {
  const site = value.trim();
  if (!site) return "";
  if (site.includes("—")) throw new Error("Use a hyphen, not an em dash.");
  if (site.length > 200) throw new Error("Keep the website to 200 characters.");
  let url: URL;
  try {
    url = new URL(site);
  } catch {
    throw new Error("Website needs a full link, starting with https://.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Website needs a full link, starting with https://.");
  }
  return url.toString();
}

export async function saveGeneralSettings(input: { crmName: string; ownerName: string; ownerSiteUrl: string }) {
  assertLocalWriteAllowed();
  const crmName = cleanText(input.crmName, "CRM name");
  const ownerName = cleanText(input.ownerName, "name");
  const ownerSiteUrl = cleanWebsite(input.ownerSiteUrl);
  await db.appSetting.upsert({
    where: { id: 1 },
    create: { id: 1, crmName, ownerName, ownerSiteUrl },
    update: { crmName, ownerName, ownerSiteUrl },
  });
  refresh();
}
