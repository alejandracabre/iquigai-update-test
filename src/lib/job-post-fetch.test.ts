import assert from "node:assert/strict";
import test from "node:test";
import { fetchJobPost, jobPostSource, type Fetcher } from "./job-post-fetch";

const LONG = "You will own the data platform roadmap and work with engineering. ".repeat(6);

function fake(routes: Record<string, { status?: number; body: unknown }>): { fetcher: Fetcher; calls: string[] } {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    const hit = routes[url];
    if (!hit) return { ok: false, status: 404, text: "" };
    const status = hit.status ?? 200;
    return { ok: status < 400, status, text: typeof hit.body === "string" ? hit.body : JSON.stringify(hit.body) };
  };
  return { fetcher, calls };
}

test("the source comes from the job post link", () => {
  assert.deepEqual(jobPostSource("https://jobs.ashbyhq.com/wynd-labs/8f1c2d3e-aaaa"), { kind: "ashby", board: "wynd-labs", jobId: "8f1c2d3e-aaaa" });
  assert.deepEqual(jobPostSource("https://job-boards.greenhouse.io/acme/jobs/4012345?gh_src=x"), { kind: "greenhouse", board: "acme", jobId: "4012345" });
  assert.deepEqual(jobPostSource("jobs.lever.co/acme/abc-123"), { kind: "lever", company: "acme", jobId: "abc-123", eu: false });
  assert.equal(jobPostSource("https://acme.com/careers/pm")?.kind, "page");
  assert.equal(jobPostSource("http://localhost:3000/x"), null);
  assert.equal(jobPostSource("http://192.168.1.4/job"), null);
});

test("Ashby: the job comes from the public posting API", async () => {
  const { fetcher, calls } = fake({
    "https://api.ashbyhq.com/posting-api/job-board/wynd-labs": {
      body: { jobs: [{ id: "other", title: "Engineer", descriptionPlain: "x" }, { id: "8f1c", title: "Product Manager", descriptionPlain: LONG }] },
    },
  });
  const result = await fetchJobPost("https://jobs.ashbyhq.com/wynd-labs/8f1c", fetcher);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.source, "Ashby");
    assert.match(result.text, /^Product Manager\n\nYou will own/);
  }
  assert.deepEqual(calls, ["https://api.ashbyhq.com/posting-api/job-board/wynd-labs"]);
});

test("Ashby: a closed job says why", async () => {
  const { fetcher } = fake({ "https://api.ashbyhq.com/posting-api/job-board/wynd-labs": { body: { jobs: [] } } });
  const result = await fetchJobPost("https://jobs.ashbyhq.com/wynd-labs/8f1c", fetcher);
  assert.deepEqual(result, { ok: false, reason: "Ashby does not list this job anymore. It may be closed. Paste the description if you have it." });
});

test("Greenhouse and Lever use their APIs", async () => {
  const { fetcher } = fake({
    "https://boards-api.greenhouse.io/v1/boards/acme/jobs/40": { body: { title: "PM", content: `&lt;p&gt;${LONG}&lt;/p&gt;` } },
    "https://api.lever.co/v0/postings/acme/abc": { body: { text: "PM", descriptionPlain: LONG, lists: [{ text: "You have", content: "<li>SQL</li>" }] } },
  });
  const greenhouse = await fetchJobPost("https://boards.greenhouse.io/acme/jobs/40", fetcher);
  assert.equal(greenhouse.ok && greenhouse.text.startsWith("PM\n\nYou will own"), true);
  const lever = await fetchJobPost("https://jobs.lever.co/acme/abc", fetcher);
  assert.equal(lever.ok && lever.text.includes("You have\nSQL"), true);
});

test("other links read the page, and say why when they can't", async () => {
  const { fetcher } = fake({
    "https://acme.com/careers/pm": { body: `<html><body><h1>PM</h1><p>${LONG}</p></body></html>` },
    "https://spa.example.com/job": { body: '<div id="root"></div>' },
    "https://blocked.example.com/job": { status: 403, body: "" },
  });
  const page = await fetchJobPost("https://acme.com/careers/pm", fetcher);
  assert.equal(page.ok && page.source, "the page");
  const spa = await fetchJobPost("https://spa.example.com/job", fetcher);
  assert.deepEqual(spa, { ok: false, reason: "The page shows its text only in a browser. Paste the description instead." });
  const blocked = await fetchJobPost("https://blocked.example.com/job", fetcher);
  assert.equal(!blocked.ok && blocked.reason.includes("HTTP 403"), true);
});
