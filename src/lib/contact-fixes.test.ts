import assert from "node:assert/strict";
import test from "node:test";
import { addContactPatch, companyOnLink, companySuggestion, nameFromHandle, nameNeedsFixing, planContactUpdate, suggestedName } from "./contact-fixes";

test("URLs, LinkedIn handles and empty names need a real name", () => {
  assert.equal(nameNeedsFixing("https://www.linkedin.com/in/kai-r-4f2c9d1e7/"), true);
  assert.equal(nameNeedsFixing("www.linkedin.com/in/dana"), true);
  assert.equal(nameNeedsFixing("linkedin.com/in/dana-lee"), true);
  assert.equal(nameNeedsFixing("kai-r-4f2c9d1e7"), true);
  assert.equal(nameNeedsFixing("dana-lee"), true);
  assert.equal(nameNeedsFixing("dana_lee_42"), true);
  assert.equal(nameNeedsFixing(""), true);
  assert.equal(nameNeedsFixing("Unnamed"), true);
});

test("real names are left alone", () => {
  for (const name of ["Kai R", "Dana Lee", "Jean-Luc Moreau", "Jean-Luc", "Cher", "María José", "O'Brien", "Anne-Marie 2nd"]) {
    assert.equal(nameNeedsFixing(name), false, name);
  }
});

test("a name is suggested from the URL or handle", () => {
  assert.equal(nameFromHandle("https://www.linkedin.com/in/kai-r-4f2c9d1e7/"), "Kai R");
  assert.equal(nameFromHandle("kai-r-4f2c9d1e7"), "Kai R");
  assert.equal(nameFromHandle("https://linkedin.com/in/dana-lee?trk=x"), "Dana Lee");
  assert.equal(nameFromHandle("https://www.linkedin.com/in/jos%C3%A9-p%C3%A9rez-123/"), "José Pérez");
  assert.equal(nameFromHandle("123456"), null);
  assert.equal(suggestedName("https://www.linkedin.com/in/kai-r-4f2c9d1e7/", null), "Kai R");
  assert.equal(suggestedName("", "https://www.linkedin.com/in/dana-lee-9a8b"), "Dana Lee");
  assert.equal(suggestedName("Dana Lee", "https://www.linkedin.com/in/someone-else"), null);
});

test("the company is suggested only when every linked card is at one company", () => {
  const brightloop = { id: "co_w", name: "Brightloop" };
  const acme = { id: "co_a", name: "Acme" };
  assert.deepEqual(companySuggestion(null, [brightloop]), brightloop);
  assert.deepEqual(companySuggestion(null, [brightloop, brightloop]), brightloop);
  assert.equal(companySuggestion(null, [brightloop, acme]), null);
  assert.equal(companySuggestion(null, []), null);
  assert.equal(companySuggestion("co_a", [brightloop]), null);
});

test("add_contact fills a URL name or empty title, never a real one", () => {
  const url = { firstName: "https://www.linkedin.com/in/kai-r-4f2c9d1e7/", lastName: "", title: null };
  assert.deepEqual(addContactPatch(url, { name: "Kai Romero", position: "CTO" }), { firstName: "Kai", lastName: "Romero", title: "CTO" });
  const handle = { firstName: "kai-r-4f2c9d1e7", lastName: "", title: "Founder" };
  assert.deepEqual(addContactPatch(handle, { name: "Kai Romero", position: "CTO" }), { firstName: "Kai", lastName: "Romero" });
  const real = { firstName: "Dana", lastName: "Lee", title: "" };
  assert.deepEqual(addContactPatch(real, { name: "Dana L", position: "VP Product" }), { title: "VP Product" });
  // A handle passed in never replaces anything.
  assert.deepEqual(addContactPatch(url, { name: "kai-r-4f2c9d1e7", position: null }), {});
});

test("linking a contact with no company gives them the card's company", () => {
  const card = { companyId: "co_w", companyName: "Brightloop" };
  assert.deepEqual(companyOnLink({ companyId: null, company: null }, card), { companyId: "co_w", company: "Brightloop" });
  // Older company text is kept as written.
  assert.deepEqual(companyOnLink({ companyId: null, company: "Wynd Labs Inc" }, card), { companyId: "co_w", company: "Wynd Labs Inc" });
  // A contact who has a company keeps it.
  assert.equal(companyOnLink({ companyId: "co_a", company: "Acme" }, card), null);
});

test("update_contact changes only what was sent and lists it", () => {
  const existing = { firstName: "kai-r-4f2c9d1e7", lastName: "", title: null, company: null, companyId: null, email: null, relationship: "other" };
  const plan = planContactUpdate(existing, { name: "Kai Romero", title: null, company: { id: "co_w", name: "Brightloop" }, email: null, relationship: "hiring_manager" });
  assert.deepEqual(plan.patch, { firstName: "Kai", lastName: "Romero", companyId: "co_w", company: "Brightloop", relationship: "hiring_manager" });
  assert.deepEqual(plan.changes.map((change) => change.field), ["name", "company", "relationship"]);
  const same = planContactUpdate({ ...existing, firstName: "Kai", lastName: "Romero" }, { name: "Kai Romero", title: null, company: null, email: null, relationship: "other" });
  assert.deepEqual(same, { patch: {}, changes: [] });
});
