import assert from "node:assert/strict";
import test from "node:test";
import { backupsToDrop, csvTable, databaseSizeLabel, exclusionNote, scrubSecrets, storeZip } from "./zip-store";

test("a stored zip keeps the file bytes", () => {
  const zip = storeZip([{ name: "hello.txt", data: new TextEncoder().encode("hello") }], new Date("2026-12-03T15:00:00Z"));
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.ok(zip.length > 40);
});

test("csv quotes commas and dates stay readable", () => {
  const csv = csvTable([{ name: "Ada, Jr", when: new Date("2026-12-03T00:00:00.000Z"), empty: null }]);
  assert.match(csv, /"Ada, Jr"/);
  assert.match(csv, /2026-12-03T00:00:00.000Z/);
});

test("database size is shown against the 1 GB limit", () => {
  assert.equal(databaseSizeLabel(12 * 1024 * 1024), "12 MB of 1,024 MB");
  assert.equal(databaseSizeLabel(null), "Database size is unavailable.");
});

test("secret fields stay out of the backup and the note says so", () => {
  const scrubbed = scrubSecrets([{ id: "1", auth: "secret", p256dh: "key", endpoint: "https://push.example" }]);
  assert.deepEqual(scrubbed.fields, ["auth", "p256dh"]);
  assert.equal("auth" in scrubbed.rows[0], false);
  assert.equal(scrubbed.rows[0]?.endpoint, "https://push.example");
  assert.match(exclusionNote(scrubbed.fields), /GoogleToken is left out/);
  assert.match(exclusionNote(scrubbed.fields), /No MCP token table/);
});

test("only the newest eight backups are kept", () => {
  const items = Array.from({ length: 10 }, (_item, index) => ({
    pathname: `backups/crm-${index}.zip`,
    uploadedAt: `2026-01-${String(index + 1).padStart(2, "0")}`,
  }));
  assert.deepEqual(backupsToDrop(items), ["backups/crm-1.zip", "backups/crm-0.zip"]);
});
