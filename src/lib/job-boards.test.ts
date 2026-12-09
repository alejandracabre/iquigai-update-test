import assert from "node:assert/strict";
import test from "node:test";
import { boardFromUrl, careersLinks, detectBoard, hopLinks, isPmTitle, jobsFromHtml, parseBreezy, parseGreenhouse, pathLabel, slugFromDomain } from "./job-boards";

test("PM titles keep product roles and drop nearby ones", () => {
  assert.equal(isPmTitle("Senior Product Manager"), true);
  assert.equal(isPmTitle("Staff PM"), true);
  assert.equal(isPmTitle("Head of Product"), true);
  assert.equal(isPmTitle("Director of Product"), true);
  assert.equal(isPmTitle("VP of Product"), true);
  assert.equal(isPmTitle("Product Lead"), true);
  assert.equal(isPmTitle("Product Owner"), true);
  assert.equal(isPmTitle("Product Marketing Manager"), false);
  assert.equal(isPmTitle("Product Designer"), false);
  assert.equal(isPmTitle("Project Manager"), false);
});

test("a careers link and an embedded board slug are read exactly", () => {
  const html = `<nav><a href="/company/careers">Careers</a></nav><script src="https://boards.greenhouse.io/embed/job_board/js?for=initrode"></script>`;
  assert.deepEqual(careersLinks(html, "https://www.initrode.example/"), ["https://www.initrode.example/company/careers"]);
  assert.deepEqual(detectBoard(html, "https://www.initrode.example/careers"), { board: "greenhouse", slug: "initrode" });
  assert.equal(slugFromDomain("https://www.withglobex.example/"), "withglobex");
});

test("greenhouse jobs keep only PM roles and do not invent a count", () => {
  const roles = parseGreenhouse({
    jobs: [
      { title: "Senior Product Manager", absolute_url: "https://boards.greenhouse.io/acme/jobs/1", location: { name: "Remote" }, content: "<p>Build</p>" },
      { title: "Product Designer", absolute_url: "https://boards.greenhouse.io/acme/jobs/2", location: { name: "NYC" }, content: "" },
    ],
  });
  assert.equal(roles?.length, 1);
  assert.equal(roles?.[0]?.title, "Senior Product Manager");
  assert.equal(roles?.[0]?.remote, "yes");
  assert.equal(parseGreenhouse({ error: "missing" }), null);
});

test("a careers page link to Breezy is a board, two hops at most", () => {
  const html = `<a href="https://synergy.breezy.hr/">Open roles</a><script src="https://synergy.breezy.hr/embed/js?bzsrc=jswidget"></script><iframe src="https://jobs.lever.co/acme"></iframe><button data-href="https://example.com/jobs">View jobs</button>`;
  assert.deepEqual(boardFromUrl("https://synergy.breezy.hr/"), { board: "breezy", slug: "synergy" });
  assert.deepEqual(detectBoard(html, "https://synergy.example/company/careers"), { board: "breezy", slug: "synergy" });
  const links = hopLinks(html, "https://synergy.example/company/careers");
  assert.equal(links[0], "https://synergy.breezy.hr/");
  assert.ok(links.some((link) => link.startsWith("https://jobs.lever.co/acme")));
  assert.ok(links.includes("https://example.com/jobs"));
  assert.equal(
    pathLabel(["https://synergy.example/", "https://synergy.example/company/careers", "https://synergy.breezy.hr/"]),
    "synergy.example/company/careers → synergy.breezy.hr",
  );
});

test("breezy json keeps the PM role", () => {
  const roles = parseBreezy([
    { name: "Senior Product Manager", url: "https://synergy.breezy.hr/p/pm", location: { name: "Cleveland, OH", is_remote: true }, published_date: "2026-10-08T13:10:02.139Z" },
    { name: "Data Engineer II", url: "https://synergy.breezy.hr/p/de", location: { name: "Akron, OH" } },
  ]);
  assert.equal(roles?.length, 1);
  assert.equal(roles?.[0]?.title, "Senior Product Manager");
  assert.equal(roles?.[0]?.remote, "yes");
});

test("more board hosts are recognized", () => {
  assert.deepEqual(boardFromUrl("https://acme.jobs.personio.de/xml"), { board: "personio", slug: "acme" });
  assert.deepEqual(boardFromUrl("https://acme.applytojob.com/apply"), { board: "jazzhr", slug: "acme" });
  assert.deepEqual(boardFromUrl("https://acme.pinpointhq.com/postings.json"), { board: "pinpoint", slug: "acme" });
  assert.deepEqual(boardFromUrl("https://jobs.gem.com/acme"), { board: "gem", slug: "acme" });
  assert.deepEqual(boardFromUrl("https://jobs.jobvite.com/acme/jobs"), { board: "jobvite", slug: "acme" });
  assert.deepEqual(boardFromUrl("https://acme.icims.com/jobs/search"), { board: "icims", slug: "acme" });
  assert.deepEqual(boardFromUrl("https://app.dover.com/acme"), { board: "dover", slug: "acme" });
});

test("a careers page that lists jobs is read from the page", () => {
  const html = `<a href="/jobs/pm">Principal Product Manager</a><a href="/jobs/design">Product Designer</a>`;
  const roles = jobsFromHtml(html, "https://example.com/careers");
  assert.equal(roles.length, 1);
  assert.equal(roles[0]?.url, "https://example.com/jobs/pm");
});

test("the board comes from the job post link before any guess", async () => {
  const { boardFromJobPosts, mayGuessBoard } = await import("./job-boards");
  assert.deepEqual(boardFromJobPosts([null, "https://www.linkedin.com/jobs/view/1", "https://jobs.ashbyhq.com/wynd-labs/8f1c"]), { board: "ashby", slug: "wynd-labs" });
  assert.equal(boardFromJobPosts(["https://www.linkedin.com/jobs/view/1"]), null);
  assert.equal(mayGuessBoard([]), true);
  assert.equal(mayGuessBoard([null, " "]), true);
  // Any job post link, even one without a known board, stops the guess.
  assert.equal(mayGuessBoard(["https://www.linkedin.com/jobs/view/1"]), false);
});
