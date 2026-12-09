import assert from "node:assert/strict";
import test from "node:test";
import { assertLocalWriteAllowed, databaseHost, isDeployedOnVercel, isProductionDatabase, localWriteBlocked, MISSING_PRODUCTION_HOST } from "./database-host";

const PROD_URL = "postgresql://user:secret@ep-example-host-pooler.example.net/neondb?sslmode=require";
const DEV_URL = "postgresql://user:secret@ep-example-dev.example.net/neondb";
const escape = (value: string) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

function withEnv(values: Record<string, string | undefined>, run: () => void) {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("the production host is recognized without keeping the password", () => {
  withEnv({ CRM_PRODUCTION_HOST: "ep-example-host" }, () => {
    const host = databaseHost(PROD_URL);
    assert.equal(host, "ep-example-host-pooler.example.net");
    assert.equal(isProductionDatabase(host), true);
    assert.equal(localWriteBlocked(host, undefined), true);
    assert.equal(localWriteBlocked(host, "development"), true);
    assert.equal(localWriteBlocked(host, "production"), false);
    assert.equal(isProductionDatabase("ep-calm-leaf-123.example.net"), false);
  });
});

test("only production and preview deployments count as Vercel", () => {
  assert.equal(isDeployedOnVercel("production"), true);
  assert.equal(isDeployedOnVercel("preview"), true);
  assert.equal(isDeployedOnVercel("development"), false);
  assert.equal(isDeployedOnVercel(""), false);
  assert.equal(isDeployedOnVercel(undefined), false);
});

test("locally, a write refuses when CRM_PRODUCTION_HOST is missing", () => {
  withEnv({ CRM_PRODUCTION_HOST: undefined, VERCEL_ENV: undefined, DATABASE_URL: DEV_URL }, () => {
    assert.throws(() => assertLocalWriteAllowed(), escape(MISSING_PRODUCTION_HOST));
  });
});

test("locally, a write refuses on the production host", () => {
  withEnv({ CRM_PRODUCTION_HOST: "ep-example-host", VERCEL_ENV: undefined, DATABASE_URL: PROD_URL }, () => {
    assert.throws(() => assertLocalWriteAllowed(), /This database host is production/);
  });
});

test("locally, a write is allowed on a dev host when the marker is set", () => {
  withEnv({ CRM_PRODUCTION_HOST: "ep-example-host", VERCEL_ENV: undefined, DATABASE_URL: DEV_URL }, () => {
    assert.equal(assertLocalWriteAllowed(), "ep-example-dev.example.net");
  });
});

test("a pulled VERCEL_ENV=development still counts as local", () => {
  withEnv({ CRM_PRODUCTION_HOST: undefined, VERCEL_ENV: "development", DATABASE_URL: DEV_URL }, () => {
    assert.throws(() => assertLocalWriteAllowed(), escape(MISSING_PRODUCTION_HOST));
  });
});

test("on Vercel, app writes are allowed without CRM_PRODUCTION_HOST", () => {
  for (const vercelEnv of ["production", "preview"]) {
    withEnv({ CRM_PRODUCTION_HOST: undefined, VERCEL_ENV: vercelEnv, DATABASE_URL: PROD_URL }, () => {
      assert.equal(assertLocalWriteAllowed(), "ep-example-host-pooler.example.net");
    });
  }
});

test("on Vercel, app writes to the production host are allowed even with the marker set", () => {
  withEnv({ CRM_PRODUCTION_HOST: "ep-example-host", VERCEL_ENV: "production", DATABASE_URL: PROD_URL }, () => {
    assert.equal(assertLocalWriteAllowed(), "ep-example-host-pooler.example.net");
  });
});
