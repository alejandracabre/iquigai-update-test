import { execSync } from "node:child_process";

const env = process.env.VERCEL_ENV ?? "missing";
if (env !== "production") {
  console.log(`Skipping prisma migrate deploy. VERCEL_ENV is ${env}.`);
  process.exit(0);
}

const direct = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL || "";
if (direct) process.env.DATABASE_URL = direct;
console.log(`database host: ${hostOf(direct)}`);
// This only runs in a Vercel production build, against the project's own
// database, so it does not need CRM_PRODUCTION_HOST.
console.log("Running prisma migrate deploy. VERCEL_ENV is production.");
execSync("prisma migrate deploy", { stdio: "inherit", env: process.env });

function hostOf(value) {
  try {
    return new URL(value).hostname || "missing";
  } catch {
    return "missing";
  }
}
