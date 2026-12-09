import { existsSync, readFileSync } from "node:fs";

function localNames(): Record<string, string> {
  const path = "company-names.local.json";
  if (!existsSync(path)) return {};
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const names: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") names[key] = value;
    }
    return names;
  } catch {
    return {};
  }
}

export function displayName(value: string): string {
  const key = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return localNames()[key] ?? value;
}
