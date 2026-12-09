import assert from "node:assert/strict";
import test from "node:test";
import { resolveGeneralSettings } from "./general-settings";

test("nothing saved and no env name uses the owner, then Iquigai CRM", () => {
  const empty = resolveGeneralSettings(null, {});
  assert.equal(empty.name, "Iquigai CRM");
  assert.equal(empty.ownerName, "the user");
  assert.equal(empty.ownerVoiceName, "");
  assert.equal(empty.ownerSiteUrl, "");
  assert.equal(empty.calendarName, "Iquigai CRM follow-ups");

  const owned = resolveGeneralSettings(null, { CRM_OWNER_NAME: "Sam" });
  assert.equal(owned.name, "Sam CRM");
  assert.equal(owned.ownerName, "Sam");
});

test("CRM_NAME stays the fallback and a saved name wins", () => {
  const env = { CRM_NAME: "Sam CRM", CRM_OWNER_NAME: "Sam", CRM_OWNER_SITE_URL: "https://example.com" };
  const fallback = resolveGeneralSettings(null, env);
  assert.equal(fallback.name, "Sam CRM");
  assert.equal(fallback.ownerSiteUrl, "https://example.com");

  const saved = resolveGeneralSettings({ crmName: "Northwind CRM", ownerName: "Riley", ownerSiteUrl: "https://northwind.example" }, env);
  assert.equal(saved.name, "Northwind CRM");
  assert.equal(saved.ownerName, "Riley");
  assert.equal(saved.ownerSiteUrl, "https://northwind.example");
});

test("a blank saved website hides the link, and a blank name falls back", () => {
  const row = { crmName: "  ", ownerName: "", ownerSiteUrl: "" };
  const resolved = resolveGeneralSettings(row, { CRM_NAME: "Example CRM", CRM_OWNER_SITE_URL: "https://example.com" });
  assert.equal(resolved.name, "Example CRM");
  assert.equal(resolved.ownerSiteUrl, "");
});
