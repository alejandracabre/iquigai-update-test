import assert from "node:assert/strict";
import test from "node:test";
import { dueDigestText, payloadUsesFractional, resolvePipelineSettings } from "./pipeline-settings";

test("a new install uses the default names and keeps the env name as a fallback", () => {
  assert.deepEqual(resolvePipelineSettings(null, {}), {
    job: "Job search",
    fractional: "Freelance & consulting",
    secondEnabled: true,
  });
  assert.equal(resolvePipelineSettings(null, { CRM_PIPELINE_FRACTIONAL: "Fractional PM" }).fractional, "Fractional PM");
  assert.equal(
    resolvePipelineSettings({ jobName: "Applications", fractionalName: "Advisory", secondEnabled: false }, { CRM_PIPELINE_FRACTIONAL: "Fractional PM" }).fractional,
    "Advisory",
  );
  assert.equal(resolvePipelineSettings({ jobName: "  ", fractionalName: " ", secondEnabled: false }, {}).job, "Job search");
});

test("the digest names the pipelines that have something due", () => {
  const labels = { job: "Job search", fractional: "Fractional PM" };
  assert.equal(dueDigestText(1, ["job"], labels), "1 thing due in Job search");
  assert.equal(dueDigestText(3, ["job", "fractional", "job"], labels), "3 things due in Job search and Fractional PM");
});

test("a suggestion payload can mark the second pipeline", () => {
  assert.equal(payloadUsesFractional(JSON.stringify({ pipeline: "fractional" })), true);
  assert.equal(payloadUsesFractional(JSON.stringify({ pipeline: "job" })), false);
  assert.equal(payloadUsesFractional("not json"), false);
});
