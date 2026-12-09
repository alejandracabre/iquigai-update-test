// Get a job description from a job post link. Public job board APIs first
// (Ashby, Greenhouse, Lever), then the page itself. The fetch is passed in,
// so tests run without the network.
import { htmlToText } from "@/lib/job-boards";

export type JobPostSource =
  | { kind: "ashby"; board: string; jobId: string }
  | { kind: "greenhouse"; board: string; jobId: string }
  | { kind: "lever"; company: string; jobId: string; eu: boolean }
  | { kind: "page"; url: string };

export type JobPostResult = { ok: true; text: string; source: string } | { ok: false; reason: string };

export type Fetcher = (url: string, init?: { accept?: string }) => Promise<{ ok: boolean; status: number; text: string } | null>;

const MIN_TEXT = 200;

export function jobPostSource(value: string): JobPostSource | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!publicHost(url.hostname)) return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "jobs.ashbyhq.com" && parts[0] && parts[1]) return { kind: "ashby", board: parts[0], jobId: parts[1] };
  if ((host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") && parts[0] && parts[1] === "jobs" && parts[2]) {
    return { kind: "greenhouse", board: parts[0], jobId: parts[2].replace(/\D.*$/, "") };
  }
  if ((host === "jobs.lever.co" || host === "jobs.eu.lever.co") && parts[0] && parts[1]) {
    return { kind: "lever", company: parts[0], jobId: parts[1], eu: host.includes(".eu.") };
  }
  return { kind: "page", url: url.toString() };
}

// Local and private addresses are never fetched.
function publicHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (!name.includes(".") || name === "localhost" || name.endsWith(".localhost") || name.endsWith(".local") || name.endsWith(".internal")) return false;
  if (/^(127|10|0)\./.test(name) || /^192\.168\./.test(name) || /^169\.254\./.test(name) || /^172\.(1[6-9]|2\d|3[01])\./.test(name)) return false;
  if (name.includes(":")) return false;
  return true;
}

export async function fetchJobPost(value: string, fetcher: Fetcher): Promise<JobPostResult> {
  const source = jobPostSource(value);
  if (!source) return { ok: false, reason: "That job post link is not a public web address. Paste the description instead." };
  if (source.kind === "ashby") {
    const data = await json(fetcher, `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(source.board)}`);
    const jobs = Array.isArray(field(data, "jobs")) ? (field(data, "jobs") as unknown[]) : null;
    if (!jobs) return { ok: false, reason: `Ashby did not return the ${source.board} job board. Paste the description instead.` };
    const job = jobs.find((item) => text(field(item, "id")) === source.jobId || text(field(item, "jobUrl")).includes(source.jobId));
    if (!job) return { ok: false, reason: "Ashby does not list this job anymore. It may be closed. Paste the description if you have it." };
    return done(withTitle(text(field(job, "title")), text(field(job, "descriptionPlain")) || htmlToText(text(field(job, "descriptionHtml")))), "Ashby");
  }
  if (source.kind === "greenhouse") {
    const data = await json(fetcher, `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(source.board)}/jobs/${encodeURIComponent(source.jobId)}`);
    if (!data) return { ok: false, reason: "Greenhouse does not list this job anymore. It may be closed. Paste the description if you have it." };
    return done(withTitle(text(field(data, "title")), htmlToText(decodeEntities(text(field(data, "content"))))), "Greenhouse");
  }
  if (source.kind === "lever") {
    const host = source.eu ? "https://api.eu.lever.co" : "https://api.lever.co";
    const data = await json(fetcher, `${host}/v0/postings/${encodeURIComponent(source.company)}/${encodeURIComponent(source.jobId)}`);
    if (!data) return { ok: false, reason: "Lever does not list this job anymore. It may be closed. Paste the description if you have it." };
    const lists = Array.isArray(field(data, "lists")) ? (field(data, "lists") as unknown[]) : [];
    const body = [
      text(field(data, "descriptionPlain")),
      ...lists.map((item) => `${text(field(item, "text"))}\n${htmlToText(text(field(item, "content")))}`),
      text(field(data, "additionalPlain")),
    ].filter(Boolean);
    return done(withTitle(text(field(data, "text")), body.join("\n\n")), "Lever");
  }
  const page = await fetcher(source.url, { accept: "text/html" });
  if (!page) return { ok: false, reason: "Couldn't reach the job post. Paste the description instead." };
  if (!page.ok) return { ok: false, reason: `The job post page answered with an error (HTTP ${page.status}). Paste the description instead.` };
  const body = htmlToText(page.text);
  if (body.length < MIN_TEXT) return { ok: false, reason: "The page shows its text only in a browser. Paste the description instead." };
  return { ok: true, text: body, source: "the page" };
}

function done(body: string, source: string): JobPostResult {
  const clean = body.trim();
  if (clean.length < MIN_TEXT) return { ok: false, reason: `${source} returned the job but almost no description. Paste the description instead.` };
  return { ok: true, text: clean.slice(0, 20000), source };
}

function withTitle(title: string, body: string): string {
  return title && body ? `${title}\n\n${body}` : body;
}

async function json(fetcher: Fetcher, url: string): Promise<unknown> {
  const response = await fetcher(url, { accept: "application/json" });
  if (!response?.ok) return null;
  try {
    return JSON.parse(response.text) as unknown;
  } catch {
    return null;
  }
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

function decodeEntities(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

// The real fetch, used by the server action.
export const httpFetcher: Fetcher = async (url, init) => {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
      headers: { accept: init?.accept ?? "text/html", "user-agent": "AleCRM/1.0" },
    });
    return { ok: response.ok, status: response.status, text: (await response.text()).slice(0, 1_500_000) };
  } catch {
    return null;
  }
};
