import assert from "node:assert/strict";
import test from "node:test";
import { crmBasePath, crmConfig, originAllowed, ownerLabel, withBasePath } from "./config";
import { resolvePublicAddress } from "./public-address";
import { rootDiscoveryRewrites } from "./root-discovery";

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

test("on Vercel with no CRM_PUBLIC_URL, the production address is used", () => {
  const config = crmConfig({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "example-crm.vercel.app" });
  assert.equal(config.publicUrl, "https://example-crm.vercel.app/crm");
  assert.equal(config.publicUrlSource, "vercel");
  assert.deepEqual(config.allowedOrigins, ["example-crm.vercel.app"]);
  assert.equal(crmBasePath({ VERCEL_PROJECT_PRODUCTION_URL: "example-crm.vercel.app" }), "/crm");
});

test("explicit CRM_PUBLIC_URL and CRM_ALLOWED_ORIGINS win over the Vercel address", () => {
  const config = crmConfig({
    VERCEL: "1",
    VERCEL_ENV: "production",
    VERCEL_PROJECT_PRODUCTION_URL: "example-crm.vercel.app",
    CRM_PUBLIC_URL: "https://example.com/crm",
    CRM_ALLOWED_ORIGINS: "example.com",
  });
  assert.equal(config.publicUrl, "https://example.com/crm");
  assert.equal(config.publicUrlSource, "env");
  assert.deepEqual(config.allowedOrigins, ["example.com"]);
});

test("a custom CRM_PUBLIC_URL with empty origins allows its host and the Vercel host", () => {
  const config = crmConfig({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "example-crm.vercel.app", CRM_PUBLIC_URL: "https://example.com/crm" });
  assert.deepEqual(config.allowedOrigins, ["example.com", "example-crm.vercel.app"]);
});

test("on Vercel with no address at all, there is no localhost fallback", () => {
  for (const env of [{ VERCEL_ENV: "preview" }, { VERCEL: "1" }]) {
    const config = crmConfig(env);
    assert.equal(config.publicUrl, "");
    assert.equal(config.publicUrlSource, "missing");
    assert.deepEqual(config.allowedOrigins, []);
    assert.equal(crmBasePath(env), "/crm");
  }
});

test("the root discovery rewrites follow the Vercel address", () => {
  const rules = rootDiscoveryRewrites(resolvePublicAddress({ VERCEL_PROJECT_PRODUCTION_URL: "example-crm.vercel.app" }).url);
  assert.ok(rules.length > 0);
  assert.ok(rules.every((rule) => rule.destination.startsWith("https://example-crm.vercel.app/crm/")));
  assert.deepEqual(rootDiscoveryRewrites(resolvePublicAddress({ VERCEL_ENV: "preview" }).url), []);
});
