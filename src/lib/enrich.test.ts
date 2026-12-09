import assert from "node:assert/strict";
import test from "node:test";
import { cardNeedsEnrich, emptyValues, metaAfterEdits, parseEnrichment, planSuggestions, updatedLabel, valuesFromCard, type EnrichValues, type FieldMeta } from "./enrich";

const now = new Date("2026-12-01T17:00:00.000Z");

function found(partial: Partial<EnrichValues>): Partial<EnrichValues> {
  return partial;
}

test("only empty fields are suggested", () => {
  const current = emptyValues();
  current.description = "I typed this";
  const rows = planSuggestions({
    selfId: "a",
    current,
    meta: {},
    found: found({ website: "https://acme.com", description: "They build tools." }),
    sources: { website: "https://acme.com", description: "https://acme.com/about" },
    others: [],
    now,
  });
  assert.deepEqual(rows.map((row) => row.field), ["website"]);
  assert.equal(rows[0]?.overwrite, false);
});

test("a filled field with no source is left alone", () => {
  const current = emptyValues();
  current.hq = "Toronto";
  assert.equal(cardNeedsEnrich({ values: current, meta: {} }, now), true);
  const rows = planSuggestions({
    selfId: "a",
    current,
    meta: {},
    found: found({ hq: "Montreal" }),
    sources: { hq: "https://acme.com" },
    others: [],
    now,
  });
  assert.equal(rows.length, 0);
});

test("an enriched field can refresh after 90 days", () => {
  const current = emptyValues();
  current.website = "https://acme.com";
  const meta: FieldMeta = { website: { source: "https://acme.com", at: "2026-08-01T00:00:00.000Z" } };
  const rows = planSuggestions({
    selfId: "a",
    current,
    meta,
    found: found({ website: "https://acme.com/home" }),
    sources: { website: "https://acme.com" },
    others: [],
    now,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.overwrite, true);
  assert.equal(updatedLabel(meta.website!.at, now), "Updated 4 months ago");
});

test("a recent enrichment is not refreshed", () => {
  const current = emptyValues();
  current.employees = "40";
  const meta: FieldMeta = { employees: { source: "https://acme.com", at: "2026-11-01T00:00:00.000Z" } };
  const rows = planSuggestions({
    selfId: "a",
    current,
    meta,
    found: found({ employees: "50" }),
    sources: { employees: "https://acme.com/about" },
    others: [],
    now,
  });
  assert.equal(rows.length, 0);
  assert.equal(cardNeedsEnrich({ values: current, meta }, now), true);
});

test("a matching website warns about the other card", () => {
  const rows = planSuggestions({
    selfId: "new",
    current: emptyValues(),
    meta: {},
    found: found({ website: "https://www.acme.com/about" }),
    sources: { website: "https://acme.com" },
    others: [{ id: "old", company: "Acme", website: "acme.com" }],
    now,
  });
  assert.equal(rows[0]?.duplicate?.company, "Acme");
});

test("the model JSON keeps sourced lines and drops the rest", () => {
  const parsed = parseEnrichment(`Notes first
{"website":"https://acme.com","description":"They ship hardware.","fundingDate":"soon","hq":"","sources":{"website":"https://acme.com","description":"not a url"}}`);
  assert.equal(parsed.values.website, "https://acme.com");
  assert.equal(parsed.values.description, "They ship hardware.");
  assert.equal(parsed.values.fundingDate, undefined);
  assert.equal(parsed.sources.website, "https://acme.com/");
  assert.equal(parsed.sources.description, undefined);
});

test("editing a field drops its saved source", () => {
  const next = metaAfterEdits({ website: { source: "https://acme.com", at: "2026-01-01T00:00:00.000Z" } }, [
    { field: "website", changed: true },
  ]);
  assert.deepEqual(next, {});
});

test("a card with an empty website needs enrichment", () => {
  const snapshot = valuesFromCard({
    website: null,
    companyLinkedin: null,
    description: "Known",
    hq: null,
    employees: null,
    fundingRound: null,
    fundingAmount: null,
    fundingDate: null,
    investors: null,
    fieldMeta: "{}",
  });
  assert.equal(cardNeedsEnrich(snapshot, now), true);
  snapshot.values = emptyValues();
  for (const key of Object.keys(snapshot.values) as (keyof EnrichValues)[]) snapshot.values[key] = "set";
  assert.equal(cardNeedsEnrich(snapshot, now), false);
});
