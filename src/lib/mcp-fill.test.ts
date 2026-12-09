import assert from "node:assert/strict";
import test from "node:test";
import { enrichmentView, enrichUpdates, mergeDrafts, missingEnrichFields, readDrafts } from "./mcp-fill";

test("enrich fills empty fields and leaves filled ones", () => {
  const updates = enrichUpdates(
    { website: "https://northwind.example", description: "" },
    { website: "https://other.example", what_they_do: "Makes sails.", employees: "40" },
    false,
  );
  assert.deepEqual(updates, [
    { column: "employees", value: "40" },
    { column: "description", value: "Makes sails." },
  ]);
});

test("overwrite replaces a filled field", () => {
  const updates = enrichUpdates({ hq: "Toronto" }, { hq: "Montreal" }, true);
  assert.deepEqual(updates, [{ column: "hq", value: "Montreal" }]);
});

test("missing enrichment fields skip the ones that already have a value", () => {
  const row = {
    website: "https://northwind.example",
    companyLinkedin: "",
    description: "Makes sails.",
    employees: null,
    hq: "Toronto",
    fundingRound: " ",
    remotePolicy: "Remote",
  };
  assert.deepEqual(missingEnrichFields(row), ["linkedin", "employees", "funding"]);
  const view = enrichmentView(row);
  assert.equal(view.description, "Makes sails.");
  assert.equal(view.linkedin, null);
  assert.equal(view.funding, null);
  assert.deepEqual(view.missing, ["linkedin", "employees", "funding"]);
});

test("description fills what they do when that name is used", () => {
  const updates = enrichUpdates({ description: "" }, { description: "Makes sails." }, false);
  assert.deepEqual(updates, [{ column: "description", value: "Makes sails." }]);
});

test("a draft is stored by kind and can be read back", () => {
  const stored = mergeDrafts("{}", "first touch", "Hello from Montreal.");
  assert.equal(readDrafts(stored)["first touch"], "Hello from Montreal.");
  const next = mergeDrafts(stored, "cover letter", "I am applying.");
  assert.equal(readDrafts(next)["first touch"], "Hello from Montreal.");
  assert.equal(readDrafts(next)["cover letter"], "I am applying.");
});
