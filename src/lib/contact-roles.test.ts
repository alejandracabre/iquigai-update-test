import assert from "node:assert/strict";
import test from "node:test";
import { CONTACT_ROLES, contactRoleChoices } from "./contact-roles";

test("the standard contact roles end with Other", () => {
  assert.deepEqual([...CONTACT_ROLES], ["Founder", "Hiring manager", "Recruiter", "Interviewer", "Client", "Referrer", "Other"]);
});

test("an older free-text role stays as a choice", () => {
  assert.equal(contactRoleChoices("VP Product")[0], "VP Product");
  assert.equal(contactRoleChoices("recruiter").length, CONTACT_ROLES.length);
  assert.equal(contactRoleChoices(null).length, CONTACT_ROLES.length);
});

test("the title suggests a role", async () => {
  const { suggestRole } = await import("./contact-roles");
  const cases: Array<[string, string | null]> = [
    ["Co-founder & CEO", "Founder"],
    ["Founder", "Founder"],
    ["Owner", "Founder"],
    ["CEO at Acme", "Founder"],
    ["Senior Technical Recruiter", "Recruiter"],
    ["Head of Talent", "Recruiter"],
    ["Sourcer", "Recruiter"],
    ["People Partner", "Recruiter"],
    ["Head of Product", "Hiring manager"],
    ["VP Product", "Hiring manager"],
    ["VP of Product", "Hiring manager"],
    ["Director of Product", "Hiring manager"],
    ["CPO", "Hiring manager"],
    ["Product Lead, Payments", "Hiring manager"],
    ["Product Owner", null],
    ["Software Engineer", null],
    ["Procedure analyst", null],
    ["", null],
  ];
  for (const [title, role] of cases) assert.equal(suggestRole(title), role, title);
});

test("a set role is never replaced by a suggestion", async () => {
  const { roleOnLink } = await import("./contact-roles");
  assert.equal(roleOnLink({ chosen: null, saved: null, title: "Founder" }), "Founder");
  assert.equal(roleOnLink({ chosen: "", saved: "Interviewer", title: "Founder" }), "Interviewer");
  assert.equal(roleOnLink({ chosen: "Client", saved: "Interviewer", title: "Founder" }), "Client");
  assert.equal(roleOnLink({ chosen: null, saved: null, title: "Engineer" }), null);
});
