import assert from "node:assert/strict";
import test from "node:test";
import { clampMessage, draftLayout, linkedInTarget } from "./drafts";

test("the next step picks the drafts that belong in front", () => {
  assert.deepEqual(draftLayout("Networking").primary, ["first_touch"]);
  assert.deepEqual(draftLayout("Send application").primary, ["cv", "cover"]);
  assert.deepEqual(draftLayout("Follow up").primary, ["follow_up"]);
  assert.deepEqual(draftLayout("Hiring manager interview").primary, ["prep", "thank_you"]);
  assert.deepEqual(draftLayout("Research company").primary, []);
  assert.equal(draftLayout("Networking").more.includes("first_touch"), false);
});

test("a LinkedIn message stays under 300 characters", () => {
  assert.equal(clampMessage("Hello there."), "Hello there.");
  const long = `${"A".repeat(220)}. ${"B".repeat(200)}`;
  const cut = clampMessage(long);
  assert.ok(cut.length <= 300);
  assert.ok(cut.endsWith("."));
});

test("a contact profile opens LinkedIn, and a missing contact offers a search", () => {
  assert.equal(
    linkedInTarget({ contactUrl: "https://www.linkedin.com/in/ada", contactName: "Ada", companyUrl: null, company: "Acme" }).label,
    "Open LinkedIn",
  );
  const search = linkedInTarget({ contactUrl: null, contactName: null, companyUrl: null, company: "Acme" });
  assert.equal(search.label, "Find on LinkedIn");
  assert.match(search.href, /linkedin\.com\/search/);
});
