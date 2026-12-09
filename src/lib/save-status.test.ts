import assert from "node:assert/strict";
import test from "node:test";
import { SAVED_MS, nextSaveStatus, saveStatusText, type SaveStatus } from "./save-status";

test("Save shows Saving..., then Saved, which fades after about 2 seconds", () => {
  let status: SaveStatus = { state: "idle" };
  status = nextSaveStatus(status, { type: "start" });
  assert.equal(saveStatusText(status), "Saving...");
  status = nextSaveStatus(status, { type: "done" });
  assert.equal(saveStatusText(status), "Saved");
  assert.equal(SAVED_MS, 2000);
  status = nextSaveStatus(status, { type: "clear" });
  assert.equal(saveStatusText(status), null);
});

test("an error says what failed and stays until the next save", () => {
  let status: SaveStatus = nextSaveStatus({ state: "saving" }, { type: "fail", message: "Couldn't save that record." });
  assert.equal(saveStatusText(status), "Couldn't save that record. Your edits are still here.");
  status = nextSaveStatus(status, { type: "clear" });
  assert.equal(status.state, "error");
  status = nextSaveStatus(status, { type: "start" });
  assert.equal(status.state, "saving");
  assert.equal(
    saveStatusText({ state: "error", message: "Failed to fetch" }),
    "Couldn't reach the CRM. Check your connection and save again. Your edits are still here.",
  );
  assert.equal(saveStatusText({ state: "error", message: "Pick a label" }), "Couldn't save: Pick a label. Your edits are still here.");
});
