import assert from "node:assert/strict";
import test from "node:test";
import { absorbUrlFields, cardLinkSet, companyNameFromUrl, displayCompany } from "./card-links";

test("website shows the domain and can come from the job post", () => {
  const stored = cardLinkSet({
    website: "https://www.roadmap.example/about",
    jobPostUrl: null,
    companyLinkedin: null,
    company: "Roadmap",
    name: "Roadmap",
  });
  assert.equal(stored.website?.label, "roadmap.example");
  assert.equal(stored.website?.href, "https://www.roadmap.example/about");

  const derived = cardLinkSet({
    website: null,
    jobPostUrl: "https://jobs.roadmap.example/pm",
    companyLinkedin: "roadmap",
    company: "Roadmap",
    name: "Roadmap",
  });
  assert.deepEqual(derived.website, { href: "https://roadmap.example", label: "roadmap.example" });
  assert.equal(derived.linkedin?.saved, true);
  assert.equal(derived.linkedin?.href, "https://roadmap");
  assert.equal(derived.linkedin?.title, "Open LinkedIn page");
});

test("a pasted company URL becomes the website and the domain name", () => {
  assert.equal(companyNameFromUrl("https://www.withglobex.example/"), "Globex");
  assert.equal(companyNameFromUrl("https://withers.example"), "Withers");
  assert.deepEqual(absorbUrlFields({ name: "Globex", company: "https://www.withglobex.example/", website: null }), {
    name: "Globex",
    company: "Globex",
    website: "https://www.withglobex.example/",
  });
  assert.deepEqual(displayCompany({ company: "https://www.withglobex.example/", name: "Globex" }), { title: "Globex", subtitle: null });
  const links = cardLinkSet({
    company: "https://www.withglobex.example/",
    name: "Globex",
    website: null,
    jobPostUrl: null,
    companyLinkedin: null,
  });
  assert.equal(links.website?.href, "https://www.withglobex.example/");
  assert.equal(links.website?.label, "withglobex.example");
  assert.equal(links.linkedin?.saved, false);
  assert.equal(links.linkedin?.title, "Search LinkedIn for Globex");
  assert.equal(links.linkedin?.href, "https://www.linkedin.com/search/results/companies/?keywords=Globex");
});

test("a job board host never becomes the website", () => {
  for (const jobPostUrl of [
    "https://careerpuck.com/examplecorp/product-manager",
    "https://boards.greenhouse.io/acme/jobs/1",
    "https://jobs.ashbyhq.com/acme/pm",
    "https://jobs.lever.co/acme/123",
  ]) {
    const links = cardLinkSet({
      website: null,
      jobPostUrl,
      companyLinkedin: null,
      company: "Acme",
      name: "Acme",
    });
    assert.equal(links.website, null, jobPostUrl);
    assert.equal(links.jobPost, jobPostUrl);
  }
  assert.equal(
    absorbUrlFields({ name: "Acme", company: "https://careerpuck.com/examplecorp/product-manager", website: null }).website,
    null,
  );
});

test("a job board is not used as the company website", () => {
  const links = cardLinkSet({
    website: " ",
    jobPostUrl: "https://jobs.lever.co/acme/123",
    companyLinkedin: null,
    company: "Acme",
    name: "Acme",
  });
  assert.equal(links.website, null);
  assert.equal(links.jobPost, "https://jobs.lever.co/acme/123");
  assert.equal(links.linkedin?.saved, false);
  assert.equal(links.linkedin?.title, "Search LinkedIn for Acme");
  assert.match(links.linkedin?.href ?? "", /keywords=Acme/);
});
