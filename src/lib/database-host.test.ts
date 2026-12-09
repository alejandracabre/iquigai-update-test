import assert from "node:assert/strict";
import test from "node:test";
import {
  assertLocalWriteAllowed,
  backgroundWrite,
  databaseHost,
  isProductionDatabase,
  isVercelProduction,
  isWriteOperation,
  localWriteBlocked,
  MISSING_PRODUCTION_HOST,
  PREVIEW_READ_ONLY,
  previewReadOnly,
} from "./database-host";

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

const LOCAL = { VERCEL: undefined, VERCEL_ENV: undefined };
const PREVIEW = { VERCEL: "1", VERCEL_ENV: "preview" };
const PRODUCTION = { VERCEL: "1", VERCEL_ENV: "production" };

test("the production host is recognized without keeping the password", () => {
  withEnv({ CRM_PRODUCTION_HOST: "ep-example-host" }, () => {
    const host = databaseHost(PROD_URL);
    assert.equal(host, "ep-example-host-pooler.example.net");
    assert.equal(isProductionDatabase(host), true);
    assert.equal(localWriteBlocked(host, undefined), true);
    assert.equal(localWriteBlocked(host, "1"), false);
    assert.equal(isProductionDatabase("ep-calm-leaf-123.example.net"), false);
  });
});

test("only VERCEL_ENV=production counts as a production deploy", () => {
  assert.equal(isVercelProduction("production"), true);
  assert.equal(isVercelProduction("preview"), false);
  assert.equal(isVercelProduction("development"), false);
  assert.equal(isVercelProduction(""), false);
  assert.equal(isVercelProduction(undefined), false);
});

test("locally, a write refuses when CRM_PRODUCTION_HOST is missing", () => {
  withEnv({ ...LOCAL, CRM_PRODUCTION_HOST: undefined, DATABASE_URL: DEV_URL }, () => {
    assert.throws(() => assertLocalWriteAllowed(), escape(MISSING_PRODUCTION_HOST));
  });
});

test("locally, a write refuses on the production host", () => {
  withEnv({ ...LOCAL, CRM_PRODUCTION_HOST: "ep-example-host", DATABASE_URL: PROD_URL }, () => {
    assert.throws(() => assertLocalWriteAllowed(), /This database host is production/);
  });
});

test("locally, a write is allowed on a dev host when the marker is set", () => {
  withEnv({ ...LOCAL, CRM_PRODUCTION_HOST: "ep-example-host", DATABASE_URL: DEV_URL }, () => {
    assert.equal(assertLocalWriteAllowed(), "ep-example-dev.example.net");
  });
});

test("a pulled VERCEL_ENV=development still counts as local", () => {
  withEnv({ ...LOCAL, VERCEL_ENV: "development", CRM_PRODUCTION_HOST: undefined, DATABASE_URL: DEV_URL }, () => {
    assert.throws(() => assertLocalWriteAllowed(), escape(MISSING_PRODUCTION_HOST));
  });
});

test("on a Vercel production deploy, writes are allowed without CRM_PRODUCTION_HOST", () => {
  withEnv({ ...PRODUCTION, CRM_PRODUCTION_HOST: undefined, DATABASE_URL: PROD_URL }, () => {
    assert.equal(assertLocalWriteAllowed(), "ep-example-host-pooler.example.net");
  });
});

test("on a Vercel production deploy, writes to its own production host are allowed with the marker set", () => {
  withEnv({ ...PRODUCTION, CRM_PRODUCTION_HOST: "ep-example-host", DATABASE_URL: PROD_URL }, () => {
    assert.equal(assertLocalWriteAllowed(), "ep-example-host-pooler.example.net");
  });
});

test("preview on the production host: writes are refused", () => {
  withEnv({ ...PREVIEW, CRM_PRODUCTION_HOST: "ep-example-host", DATABASE_URL: PROD_URL }, () => {
    assert.equal(previewReadOnly(), true);
    assert.throws(() => assertLocalWriteAllowed(), escape(PREVIEW_READ_ONLY));
  });
});

test("preview without CRM_PRODUCTION_HOST: writes are refused", () => {
  withEnv({ ...PREVIEW, CRM_PRODUCTION_HOST: undefined, DATABASE_URL: DEV_URL }, () => {
    assert.equal(previewReadOnly(), true);
    assert.throws(() => assertLocalWriteAllowed(), escape(PREVIEW_READ_ONLY));
  });
  withEnv({ ...PREVIEW, CRM_PRODUCTION_HOST: "  ", DATABASE_URL: DEV_URL }, () => {
    assert.equal(previewReadOnly(), true);
  });
});

test("preview on another host: writes are allowed", () => {
  withEnv({ ...PREVIEW, CRM_PRODUCTION_HOST: "ep-example-host", DATABASE_URL: DEV_URL }, () => {
    assert.equal(previewReadOnly(), false);
    assert.equal(assertLocalWriteAllowed(), "ep-example-dev.example.net");
  });
});

test("production: writes are allowed, with or without the marker", () => {
  for (const marker of [undefined, "ep-example-host"]) {
    withEnv({ ...PRODUCTION, CRM_PRODUCTION_HOST: marker, DATABASE_URL: PROD_URL }, () => {
      assert.equal(previewReadOnly(), false);
      assert.equal(assertLocalWriteAllowed(), "ep-example-host-pooler.example.net");
    });
  }
});

test("local work never turns read only", () => {
  for (const env of [LOCAL, { ...LOCAL, VERCEL_ENV: "development" }]) {
    withEnv({ ...env, CRM_PRODUCTION_HOST: undefined, DATABASE_URL: PROD_URL }, () => {
      assert.equal(previewReadOnly(), false);
    });
  }
});

test("background writes are skipped quietly on a read-only preview", async () => {
  const previous = { VERCEL: process.env.VERCEL, VERCEL_ENV: process.env.VERCEL_ENV, CRM_PRODUCTION_HOST: process.env.CRM_PRODUCTION_HOST, DATABASE_URL: process.env.DATABASE_URL };
  let ran = 0;
  try {
    Object.assign(process.env, { VERCEL: "1", VERCEL_ENV: "preview", CRM_PRODUCTION_HOST: "ep-example-host", DATABASE_URL: PROD_URL });
    assert.equal(await backgroundWrite(async () => ++ran), null);
    process.env.DATABASE_URL = DEV_URL;
    assert.equal(await backgroundWrite(async () => ++ran), 1);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("only Prisma write operations count as writes", () => {
  for (const op of ["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany", "$executeRaw", "$executeRawUnsafe"]) {
    assert.equal(isWriteOperation(op), true, op);
  }
  for (const op of ["findUnique", "findFirst", "findMany", "count", "aggregate", "groupBy", "$queryRaw"]) {
    assert.equal(isWriteOperation(op), false, op);
  }
});
