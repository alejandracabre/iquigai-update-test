import {
  boardFromJobPosts,
  boardFromUrl,
  boardPageUrl,
  careersLinks,
  detectBoard,
  hopLinks,
  htmlToText,
  jobsFromHtml,
  mayGuessBoard,
  pageNeedsReading,
  parseAshby,
  parseBamboo,
  parseBreezy,
  parseGem,
  parseGreenhouse,
  parseJazz,
  parseLever,
  parsePersonio,
  parsePinpoint,
  parseRecruitee,
  parseRippling,
  parseSmartRecruiters,
  parseTeamtailor,
  parseWorkable,
  parseWorkday,
  slugFromDomain,
  workdayParts,
  type FoundBoard,
  type PmPosting,
} from "@/lib/job-boards";

export type RolesStatus = "found" | "none" | "needs-reading" | "error" | "no-website";

export type RolesCheck = {
  status: RolesStatus;
  careersUrl: string | null;
  board: string | null;
  slug: string | null;
  guessed: boolean;
  roles: PmPosting[];
  path: string[];
  message: string | null;
};

const PATHS = ["/careers", "/jobs", "/company/careers"];
const GUESSED_BOARDS: FoundBoard["board"][] = [
  "greenhouse",
  "lever",
  "ashby",
  "breezy",
  "workable",
  "smartrecruiters",
  "bamboohr",
  "recruitee",
  "personio",
  "jazzhr",
  "pinpoint",
  "teamtailor",
  "rippling",
];

const empty: RolesCheck = {
  status: "none",
  careersUrl: null,
  board: null,
  slug: null,
  guessed: false,
  roles: [],
  path: [],
  message: "No public job board found",
};

export async function checkCompanyRoles(input: {
  website: string | null;
  company: string;
  boardUrl?: string | null;
  // Job post links of the company's cards. Their board comes first.
  jobPostUrls?: Array<string | null>;
}): Promise<RolesCheck> {
  const posts = input.jobPostUrls ?? [];
  const fromPost = boardFromJobPosts(posts);
  if (fromPost) {
    const boardUrl = boardPageUrl(fromPost);
    const direct = await resolveBoard(boardUrl, [boardUrl], false);
    if (direct) return direct;
  }
  const manual = absolute(input.boardUrl ?? null);
  if (manual && boardFromUrl(manual)) {
    const direct = await resolveBoard(manual, [manual], false);
    if (direct) return direct;
  }
  if (manual && !boardFromUrl(manual)) {
    const pasted = await fetchPage(manual);
    if (pasted && pasted.status < 400) {
      const found = await walk(pasted, [pasted.url], new Set([keyOf(pasted.url)]), 0);
      if (found) return found;
    }
  }

  const home = absolute(input.website);
  if (!home) return { ...empty, status: "no-website", message: "Add a website first." };
  const homepage = await fetchPage(home);
  if (!homepage) return { ...empty, status: "error", message: "The website did not load." };

  const trail = [homepage.url];
  const seen = new Set<string>([keyOf(homepage.url)]);
  let page = homepage;
  let careersUrl: string | null = null;

  const homeBoard = boardOnPage(homepage);
  if (homeBoard) return (await resolveBoard(boardPageUrl(homeBoard), trail, false)) ?? missed(trail);

  const seeds = [
    ...careersLinks(homepage.text, homepage.url),
    ...PATHS.map((path) => `${new URL(homepage.url).origin}${path}`),
  ]
    .filter((url) => !samePath(url, homepage.url))
    .slice(0, 5);

  for (const seed of seeds) {
    const next = await fetchPage(seed);
    if (!next || next.status >= 400 || samePath(next.url, homepage.url)) continue;
    page = next;
    careersUrl = next.url;
    trail.push(next.url);
    seen.add(keyOf(next.url));
    const found = await walk(next, trail, seen, 0);
    if (found) return found;
    if (trail.length >= 4) break;
  }

  if (careersUrl) {
    const listed = await withDescriptions(jobsFromHtml(page.text, page.url));
    if (listed.length || !pageNeedsReading(page.text)) {
      return {
        status: listed.length ? "found" : "none",
        careersUrl,
        board: listed.length ? "page" : null,
        slug: null,
        guessed: false,
        roles: listed,
        path: trail,
        message: listed.length ? null : "No public job board found",
      };
    }
    return { ...empty, status: "needs-reading", careersUrl, path: trail, message: null };
  }

  const guessed = mayGuessBoard(posts) ? slugFromDomain(homepage.url) : null;
  if (guessed) {
    for (const kind of GUESSED_BOARDS) {
      const candidate = { board: kind, slug: guessed };
      const roles = await fetchBoard(candidate);
      // Some boards answer with an empty list for any name, so an empty
      // guess proves nothing.
      if (!roles?.length) continue;
      const homeUrl = boardPageUrl(candidate);
      return {
        status: "found",
        careersUrl: null,
        board: kind,
        slug: guessed,
        guessed: true,
        roles,
        path: [homeUrl],
        message: null,
      };
    }
  }

  return { ...empty, path: trail };
}

async function walk(page: Page, trail: string[], seen: Set<string>, depth: number): Promise<RolesCheck | null> {
  const here = boardOnPage(page);
  if (here) return resolveBoard(boardPageUrl(here), trail, false);
  if (depth >= 2) return null;
  const links = hopLinks(page.text, page.url).filter((url) => !seen.has(keyOf(url))).slice(0, 6);
  for (const link of links) {
    const known = boardFromUrl(link);
    if (known) return resolveBoard(link, [...trail, link], false);
  }
  if (depth >= 1) return null;
  for (const link of links.slice(0, 3)) {
    const next = await fetchPage(link);
    if (!next || next.status >= 400) continue;
    seen.add(keyOf(next.url));
    const found = await walk(next, [...trail, next.url], seen, depth + 1);
    if (found) return found;
  }
  return null;
}

async function resolveBoard(url: string, trail: string[], guessed: boolean): Promise<RolesCheck | null> {
  const board = boardFromUrl(url) ?? detectBoard("", url);
  const path = trail.includes(url) ? trail : [...trail, url];
  if (!board) {
    const page = await fetchPage(url);
    if (!page || page.status >= 400) return null;
    return readPage(page, path.includes(page.url) ? path : [...path, page.url], null);
  }
  const roles = await fetchBoard(board);
  if (roles) {
    return {
      status: "found",
      careersUrl: careerUrl(path, url),
      board: board.board,
      slug: board.slug,
      guessed,
      roles,
      path,
      message: null,
    };
  }
  const page = await fetchPage(url);
  if (!page || page.status >= 400) return missed(path, board);
  return readPage(page, path.includes(page.url) ? path : [...path, page.url], board);
}

async function readPage(page: Page, path: string[], board: FoundBoard | null): Promise<RolesCheck> {
  const listed = await withDescriptions(jobsFromHtml(page.text, page.url));
  if (listed.length || !pageNeedsReading(page.text)) {
    return {
      status: listed.length ? "found" : "none",
      careersUrl: page.url,
      board: board?.board ?? (listed.length ? "page" : null),
      slug: board?.slug ?? null,
      guessed: false,
      roles: listed,
      path,
      message: listed.length ? null : "No public job board found",
    };
  }
  return { ...empty, status: "needs-reading", careersUrl: page.url, board: board?.board ?? null, slug: board?.slug ?? null, path, message: null };
}

function missed(path: string[], board?: FoundBoard): RolesCheck {
  return { ...empty, careersUrl: path[0] ?? null, board: board?.board ?? null, slug: board?.slug ?? null, path };
}

function boardOnPage(page: Page): FoundBoard | null {
  return boardFromUrl(page.url) ?? detectBoard(page.text, page.url);
}

export async function readListedRoles(html: string, pageUrl: string): Promise<PmPosting[]> {
  return withDescriptions(jobsFromHtml(html, pageUrl));
}

export async function describePostings(roles: PmPosting[]): Promise<PmPosting[]> {
  return withDescriptions(roles);
}

export async function fetchCareersPage(url: string): Promise<{ url: string; text: string } | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
      headers: { accept: "text/html", "user-agent": "AleCRM/1.0" },
    });
    if (!response.ok) return null;
    return { url: response.url || url, text: (await response.text()).slice(0, 1_500_000) };
  } catch {
    return null;
  }
}

async function fetchBoard(board: FoundBoard): Promise<PmPosting[] | null> {
  if (board.board === "greenhouse") return jsonList(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.slug)}/jobs?content=true`, parseGreenhouse);
  if (board.board === "lever") {
    const eu = board.slug.startsWith("eu:");
    const slug = eu ? board.slug.slice(3) : board.slug;
    const host = eu ? "https://api.eu.lever.co" : "https://api.lever.co";
    return jsonList(`${host}/v0/postings/${encodeURIComponent(slug)}?mode=json`, parseLever);
  }
  if (board.board === "ashby") {
    return jsonList(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.slug)}?includeCompensation=true`, parseAshby);
  }
  if (board.board === "workable") {
    return jsonList(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(board.slug)}?details=true`, parseWorkable);
  }
  if (board.board === "smartrecruiters") {
    const listed = await jsonList(
      `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(board.slug)}/postings?limit=100`,
      (data) => parseSmartRecruiters(data, board.slug),
    );
    if (!listed) return null;
    return fillDescriptions(listed, async (role) => {
      const id = role.url.split("/").pop();
      if (!id) return "";
      const detail = await fetchJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(board.slug)}/postings/${id}`);
      return htmlToText(textPath(detail, ["jobAd", "sections", "jobDescription", "text"]));
    });
  }
  if (board.board === "bamboohr") return jsonList(`https://${board.slug}.bamboohr.com/careers/list`, (data) => parseBamboo(data, board.slug));
  if (board.board === "breezy") {
    const listed = await jsonList(`https://${board.slug}.breezy.hr/json`, parseBreezy);
    return listed ? withDescriptions(listed) : null;
  }
  if (board.board === "recruitee") return jsonList(`https://${board.slug}.recruitee.com/api/offers/`, parseRecruitee);
  if (board.board === "personio") {
    for (const host of [`https://${board.slug}.jobs.personio.de`, `https://${board.slug}.jobs.personio.com`]) {
      const xml = await fetchText(`${host}/xml?language=en`);
      const roles = xml ? parsePersonio(xml, board.slug) : null;
      if (roles) return roles;
    }
    return null;
  }
  if (board.board === "jazzhr") {
    const xml = await fetchText(`https://app.jazz.co/feeds/export/jobs/${encodeURIComponent(board.slug)}`);
    return xml ? parseJazz(xml, board.slug) : null;
  }
  if (board.board === "pinpoint") return jsonList(`https://${board.slug}.pinpointhq.com/postings.json`, parsePinpoint);
  if (board.board === "gem") return jsonList(`https://api.gem.com/job_board/v0/${encodeURIComponent(board.slug)}/job_posts/`, parseGem);
  if (board.board === "dover" || board.board === "jobvite" || board.board === "icims") return null;
  if (board.board === "rippling") {
    const listed =
      (await jsonList(`https://ats.rippling.com/api/v2/board/${encodeURIComponent(board.slug)}/jobs`, parseRippling)) ??
      (await jsonList(`https://api.rippling.com/platform/api/ats/v2/board/${encodeURIComponent(board.slug)}/jobs?page=0&pageSize=100`, parseRippling));
    if (listed) return listed;
    return null;
  }
  if (board.board === "teamtailor") {
    const listed = await jsonList(`https://${board.slug}.teamtailor.com/jobs.json`, parseTeamtailor);
    if (listed) return listed;
    const page = await fetchPage(`https://${board.slug}.teamtailor.com/jobs`);
    if (!page || page.status >= 400) return null;
    return withDescriptions(jobsFromHtml(page.text, page.url));
  }
  const parts = workdayParts(board.slug);
  if (!parts) return null;
  const jobs: PmPosting[] = [];
  for (let offset = 0; offset < 200; offset += 20) {
    const data = await fetchJson(`https://${parts.host}/wday/cxs/${parts.tenant}/${parts.site}/jobs`, {
      method: "POST",
      body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: "" }),
    });
    const page = data ? parseWorkday(data, parts.host) : null;
    if (!page) return offset === 0 ? null : jobs;
    jobs.push(...page);
    const total = numberAt(data, "total");
    if (page.length < 20 || (total != null && jobs.length >= total)) break;
  }
  return fillDescriptions(jobs, async (role) => {
    const path = role.url.replace(`https://${parts.host}`, "");
    const detail = await fetchJson(`https://${parts.host}/wday/cxs/${parts.tenant}/${parts.site}${path}`);
    return htmlToText(textPath(detail, ["jobPostingInfo", "jobDescription"]));
  });
}

async function jsonList(url: string, parse: (data: unknown) => PmPosting[] | null): Promise<PmPosting[] | null> {
  const data = await fetchJson(url);
  if (!data) return null;
  return parse(data);
}

async function withDescriptions(roles: PmPosting[]): Promise<PmPosting[]> {
  return fillDescriptions(roles, async (role) => {
    const page = await fetchPage(role.url);
    return page ? htmlToText(page.text) : "";
  });
}

async function fillDescriptions(roles: PmPosting[], load: (role: PmPosting) => Promise<string>): Promise<PmPosting[]> {
  const next: PmPosting[] = [];
  for (const role of roles.slice(0, 40)) {
    if (role.description || next.length >= 15) {
      next.push(role);
      continue;
    }
    const description = await load(role).catch(() => "");
    next.push({ ...role, description: description.slice(0, 20000) });
  }
  return next;
}

type Page = { url: string; status: number; text: string };

async function fetchPage(url: string): Promise<Page | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
      headers: { accept: "text/html,application/json", "user-agent": "AleCRM/1.0" },
    });
    const text = (await response.text()).slice(0, 1_500_000);
    return { url: response.url || url, status: response.status, text };
  } catch {
    return null;
  }
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
      headers: { accept: "application/xml,text/xml,application/json", "user-agent": "AleCRM/1.0" },
    });
    if (!response.ok) return null;
    return (await response.text()).slice(0, 1_500_000);
  } catch {
    return null;
  }
}

async function fetchJson(url: string, init?: { method?: string; body?: string }): Promise<unknown | null> {
  try {
    const response = await fetch(url, {
      method: init?.method ?? "GET",
      body: init?.body,
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "user-agent": "AleCRM/1.0",
      },
    });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function absolute(value: string | null): string | null {
  const text = value?.trim();
  if (!text) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function keyOf(value: string): string {
  try {
    const url = new URL(value);
    return `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/$/, "")}`;
  } catch {
    return value;
  }
}

function careerUrl(path: string[], fallback: string): string {
  return path.find((item) => /\/(?:careers?|jobs?|company\/careers|join)(?:\/|$)/i.test(pathname(item))) ?? fallback;
}

function pathname(value: string): string {
  try {
    return new URL(value).pathname;
  } catch {
    return "";
  }
}

function samePath(left: string, right: string): boolean {
  try {
    const a = new URL(left);
    const b = new URL(right);
    return a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "") && a.pathname.replace(/\/$/, "") === b.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
}

function textPath(data: unknown, path: string[]): string {
  let current = data;
  for (const key of path) {
    if (!current || typeof current !== "object") return "";
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "string" ? current : "";
}

function numberAt(data: unknown, key: string): number | null {
  if (!data || typeof data !== "object") return null;
  const value = (data as Record<string, unknown>)[key];
  return typeof value === "number" ? value : null;
}
