import assert from "node:assert/strict";
import test from "node:test";
import { crmBasePath, crmConfig, originAllowed, ownerLabel, withBasePath } from "./config";

test("missing config uses a generic name and a local url", () => {
  const config = crmConfig({});
  assert.equal(config.name, "Iquigai CRM");
  assert.equal(config.ownerName, "the user");
  assert.equal(config.publicUrl, "http://localhost:3000/crm");
  assert.equal(config.ownerSiteUrl, "");
  assert.deepEqual(config.allowedOrigins, []);
  assert.equal(config.fractionalLabel, "Freelance & consulting");
  assert.equal(config.calendarName, "Iquigai CRM follow-ups");
  assert.equal(config.productionHost, "");
  assert.equal(crmBasePath({}), "/crm");
});

test("an owner name becomes the CRM name when CRM_NAME is empty", () => {
  const config = crmConfig({ CRM_OWNER_NAME: "Sam" });
  assert.equal(config.name, "Sam CRM");
  assert.equal(config.calendarName, "Sam CRM follow-ups");
  assert.equal(config.ownerName, "Sam");
});

test("config reads the public name, url, origins, and pipeline label", () => {
  const config = crmConfig({
    CRM_NAME: "Example CRM",
    CRM_OWNER_NAME: " Sam ",
    CRM_PUBLIC_URL: "https://example.com/crm/",
    CRM_OWNER_SITE_URL: "https://example.com",
    CRM_ALLOWED_ORIGINS: "example.com, www.example.com, example-crm.vercel.app",
    CRM_PIPELINE_FRACTIONAL: "Contract",
    CRM_PRODUCTION_HOST: "ep-example-host",
  });
  assert.equal(config.name, "Example CRM");
  assert.equal(config.ownerName, "Sam");
  assert.equal(config.publicUrl, "https://example.com/crm");
  assert.equal(config.calendarName, "Example CRM follow-ups");
  assert.equal(config.fractionalLabel, "Contract");
  assert.deepEqual(config.allowedOrigins, ["example.com", "www.example.com", "example-crm.vercel.app"]);
  assert.equal(originAllowed("example-crm-git-demo.vercel.app", config.allowedOrigins), true);
  assert.equal(originAllowed("evil.example", config.allowedOrigins), false);
  assert.equal(ownerLabel("https://www.example.com"), "example.com");
  assert.equal(crmBasePath({ CRM_PUBLIC_URL: "https://example.com/crm/" }), "/crm");
  assert.equal(crmBasePath({ CRM_PUBLIC_URL: "https://example.com" }), "");
  assert.equal(withBasePath("/crm", "/icon-192.png"), "/crm/icon-192.png");
  assert.equal(withBasePath("", "/manifest.webmanifest"), "/manifest.webmanifest");
});
