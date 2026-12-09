export const BOARD_IDS = [
  "greenhouse",
  "lever",
  "ashby",
  "workable",
  "smartrecruiters",
  "bamboohr",
  "breezy",
  "recruitee",
  "personio",
  "jazzhr",
  "pinpoint",
  "teamtailor",
  "rippling",
  "dover",
  "gem",
  "jobvite",
  "icims",
  "workday",
  "page",
] as const;

export type BoardId = (typeof BOARD_IDS)[number];

export type FoundBoard = {
  board: Exclude<BoardId, "page">;
  slug: string;
};

export type PmPosting = {
  title: string;
  location: string | null;
  remote: "yes" | "no" | null;
  postedAt: string | null;
  url: string;
  description: string;
};

const CAREER_WORDS = /careers?|jobs?|join us|we'?re hiring|we are hiring|work with us/i;
const CAREER_PATH = /\/(?:careers?|jobs?|join-us|join|work-with-us|company\/careers)(?:\/|$)/i;
const HOP_LABEL = /\b(open roles|view jobs|view openings|see positions|see open positions|apply|we'?re hiring|join us|join our team)\b/i;

const EXCLUDE_TITLE = /product marketing|product design|project manager|project management|program manager/i;
const INCLUDE_TITLE =
  /product manager|product owner|product lead|head of product|director of product|vp of product|vice president of product|group product|staff product|principal product|lead product|associate product|product management|\b(?:senior|staff|principal|group|lead|associate)\s+pm\b|\bpm\b|\bapm\b/i;

export function isPmTitle(title: string): boolean {
  const text = title.replace(/\s+/g, " ").trim();
  if (!text || EXCLUDE_TITLE.test(text)) return false;
  return INCLUDE_TITLE.test(text);
}

export function linkedInJobsHref(company: string): string {
  const query = `product manager ${company}`.trim();
  return `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(query)}`;
}

export function slugFromDomain(website: string): string | null {
  try {
    const host = new URL(abs(website)).hostname.replace(/^www\./i, "").toLowerCase();
    const label = host.split(".")[0] ?? "";
    return /^[a-z0-9][a-z0-9-]{1,60}$/.test(label) ? label : null;
  } catch {
    return null;
  }
}

export function careersLinks(html: string, pageUrl: string): string[] {
  const found: string[] = [];
  for (const anchor of anchors(html)) {
    const href = resolve(anchor.href, pageUrl);
    if (!href) continue;
    const text = anchor.text.replace(/\s+/g, " ").trim();
    if (CAREER_WORDS.test(text) || CAREER_PATH.test(pathOf(href))) found.push(href);
  }
  return unique(found);
}

export function detectBoard(html: string, pageUrl: string): FoundBoard | null {
  return boardInText(`${pageUrl}\n${html}`);
}

export function boardFromUrl(value: string): FoundBoard | null {
  const url = resolve(value, value);
  return url ? boardInText(url) : null;
}

// The hiring board named by a card's job post link wins over any guess:
// jobs.ashbyhq.com/wynd-labs/... is the Ashby board wynd-labs.
export function boardFromJobPosts(urls: Array<string | null | undefined>): FoundBoard | null {
  for (const url of urls) {
    const text = url?.trim();
    if (!text) continue;
    const board = boardFromUrl(text);
    if (board) return board;
  }
  return null;
}

// A board is guessed from the website only when no card has a job post link.
export function mayGuessBoard(urls: Array<string | null | undefined>): boolean {
  return !urls.some((url) => url?.trim());
}

export function hopLinks(html: string, pageUrl: string): string[] {
  const boards: string[] = [];
  const labeled: string[] = [];
  BOARD_URL_RE.lastIndex = 0;
  for (const match of html.matchAll(BOARD_URL_RE)) {
    const href = resolve(match[0] ?? "", pageUrl);
    if (href && boardFromUrl(href)) boards.push(href);
  }
  for (const anchor of anchors(html)) {
    const href = resolve(anchor.href, pageUrl);
    if (!href || sameDocument(href, pageUrl)) continue;
    if (boardFromUrl(href)) boards.push(href);
    else if (worthHop(href, anchor.text, pageUrl)) labeled.push(href);
  }
  for (const item of widgetUrls(html, pageUrl)) {
    if (sameDocument(item.href, pageUrl)) continue;
    if (boardFromUrl(item.href)) boards.push(item.href);
    else if (item.tag === "iframe" && CAREER_PATH.test(pathOf(item.href))) labeled.push(item.href);
    else if (item.tag !== "script" && worthHop(item.href, item.text, pageUrl)) labeled.push(item.href);
  }
  return unique([...boards].sort(boardFirst).concat(labeled)).slice(0, 8);
}

export function pathLabel(urls: string[]): string {
  const rows = urls.map((url) => ({ url, short: shortUrl(url) })).filter((row) => row.short);
  const careers = rows.findIndex((row) => CAREER_PATH.test(pathOf(row.url)));
  const sliced = careers > 0 ? rows.slice(careers) : rows;
  return sliced
    .map((row) => row.short)
    .filter((item, index, all) => item !== all[index - 1])
    .join(" → ");
}

export function boardPageUrl(board: FoundBoard): string {
  if (board.board === "greenhouse") return `https://boards.greenhouse.io/${board.slug}`;
  if (board.board === "lever") {
    const eu = board.slug.startsWith("eu:");
    return `https://jobs${eu ? ".eu" : ""}.lever.co/${eu ? board.slug.slice(3) : board.slug}`;
  }
  if (board.board === "ashby") return `https://jobs.ashbyhq.com/${board.slug}`;
  if (board.board === "workable") return `https://apply.workable.com/${board.slug}`;
  if (board.board === "smartrecruiters") return `https://jobs.smartrecruiters.com/${board.slug}`;
  if (board.board === "bamboohr") return `https://${board.slug}.bamboohr.com/careers`;
  if (board.board === "breezy") return `https://${board.slug}.breezy.hr/`;
  if (board.board === "recruitee") return `https://${board.slug}.recruitee.com/`;
  if (board.board === "personio") return `https://${board.slug}.jobs.personio.de/`;
  if (board.board === "jazzhr") return `https://${board.slug}.applytojob.com/apply`;
  if (board.board === "pinpoint") return `https://${board.slug}.pinpointhq.com/`;
  if (board.board === "teamtailor") return `https://${board.slug}.teamtailor.com/jobs`;
  if (board.board === "rippling") return `https://ats.rippling.com/${board.slug}/jobs`;
  if (board.board === "gem") return `https://jobs.gem.com/${board.slug}`;
  if (board.board === "jobvite") return `https://jobs.jobvite.com/${board.slug}/jobs`;
  if (board.board === "icims") return `https://${board.slug}.icims.com/jobs/search?ss=1&in_iframe=1`;
  if (board.board === "dover") return /^https?:\/\//i.test(board.slug) ? board.slug : `https://app.dover.com/${board.slug}`;
  const parts = workdayParts(board.slug);
  return parts ? `https://${parts.host}/${parts.site}` : board.slug;
}

export function jobsFromHtml(html: string, pageUrl: string): PmPosting[] {
  const fromLd = jobsFromJsonLd(html);
  const fromLinks = anchors(html)
    .map((anchor) => {
      const url = resolve(anchor.href, pageUrl);
      const lines = anchor.text
        .split(/\n+/)
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      const title = lines.find((line) => isPmTitle(line)) ?? "";
      const location = lines.find((line) => line !== title && line.length < 80) ?? null;
      if (!url || !title) return null;
      return posting(title, url, location, null);
    })
    .filter((item): item is PmPosting => item != null);
  return dedupePostings([...fromLd, ...fromLinks]);
}

export function pageNeedsReading(html: string): boolean {
  const text = htmlToText(html);
  if (text.length > 800) return false;
  return /enable javascript|__NEXT_DATA__|id="root"|id="app"/i.test(html) || text.length < 200;
}

export function htmlToText(html: string): string {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20000);
}

export function posting(
  title: string,
  url: string,
  location: string | null,
  postedAt: string | null,
  description = "",
  remoteFlag?: boolean | null,
): PmPosting | null {
  const cleanTitle = title.replace(/\s+/g, " ").trim();
  const cleanUrl = resolve(url, url);
  if (!cleanTitle || !cleanUrl || !isPmTitle(cleanTitle)) return null;
  return {
    title: cleanTitle,
    url: cleanUrl,
    location: location?.replace(/\s+/g, " ").trim() || null,
    remote: remoteOf(location, remoteFlag),
    postedAt: isoDate(postedAt),
    description: description.replace(/\s+/g, " ").trim().slice(0, 20000),
  };
}

export function parseGreenhouse(data: unknown): PmPosting[] | null {
  const jobs = arrayAt(data, "jobs");
  if (!jobs) return null;
  return keep(
    jobs.map((job) =>
      posting(
        textAt(job, "title"),
        textAt(job, "absolute_url"),
        textAt(job, "location", "name"),
        textAt(job, "updated_at") || textAt(job, "first_published"),
        htmlToText(textAt(job, "content")),
      ),
    ),
  );
}

export function parseLever(data: unknown): PmPosting[] | null {
  if (!Array.isArray(data)) return null;
  return keep(
    data.map((job) =>
      posting(
        textAt(job, "text"),
        textAt(job, "hostedUrl"),
        textAt(job, "categories", "location") || textAt(job, "categories", "commitment"),
        textAt(job, "createdAt"),
        htmlToText(textAt(job, "descriptionPlain") || textAt(job, "description")),
        /remote/i.test(textAt(job, "categories", "commitment")),
      ),
    ),
  );
}

export function parseAshby(data: unknown): PmPosting[] | null {
  const jobs = arrayAt(data, "jobs");
  if (!jobs) return null;
  return keep(
    jobs.map((job) =>
      posting(
        textAt(job, "title"),
        textAt(job, "jobUrl") || textAt(job, "applyUrl"),
        textAt(job, "location") || textAt(job, "address", "postalAddress", "addressLocality"),
        textAt(job, "publishedDate"),
        htmlToText(textAt(job, "descriptionHtml") || textAt(job, "descriptionPlain")),
        boolAt(job, "isRemote"),
      ),
    ),
  );
}

export function parseWorkable(data: unknown): PmPosting[] | null {
  const jobs = arrayAt(data, "jobs");
  if (!jobs) return null;
  return keep(
    jobs.map((job) => {
      const city = textAt(job, "location", "city");
      const country = textAt(job, "location", "country");
      return posting(
        textAt(job, "title"),
        textAt(job, "url") || textAt(job, "shortlink"),
        [city, country].filter(Boolean).join(", "),
        textAt(job, "created_at") || textAt(job, "published_on"),
        htmlToText(textAt(job, "description")),
      );
    }),
  );
}

export function parseSmartRecruiters(data: unknown, company: string): PmPosting[] | null {
  const jobs = arrayAt(data, "content");
  if (!jobs) return null;
  return keep(
    jobs.map((job) => {
      const id = textAt(job, "id");
      const url = id ? `https://jobs.smartrecruiters.com/${company}/${id}` : textAt(job, "ref");
      const city = textAt(job, "location", "city");
      const region = textAt(job, "location", "region");
      return posting(textAt(job, "name"), url, [city, region].filter(Boolean).join(", "), textAt(job, "releasedDate"));
    }),
  );
}

export function parseBamboo(data: unknown, slug: string): PmPosting[] | null {
  const jobs = arrayAt(data, "result");
  if (!jobs) return null;
  return keep(
    jobs.map((job) => {
      const id = textAt(job, "id");
      const city = textAt(job, "location", "city");
      const state = textAt(job, "location", "state");
      return posting(
        textAt(job, "jobOpeningName"),
        id ? `https://${slug}.bamboohr.com/careers/${id}` : "",
        [city, state].filter(Boolean).join(", "),
        null,
        htmlToText(textAt(job, "description")),
      );
    }),
  );
}

export function parseRecruitee(data: unknown): PmPosting[] | null {
  const jobs = arrayAt(data, "offers");
  if (!jobs) return null;
  return keep(
    jobs.map((job) =>
      posting(
        textAt(job, "title"),
        textAt(job, "careers_url"),
        textAt(job, "location") || textAt(job, "city"),
        textAt(job, "published_at"),
        htmlToText(textAt(job, "description")),
        boolAt(job, "remote"),
      ),
    ),
  );
}

export function parseBreezy(data: unknown): PmPosting[] | null {
  if (!Array.isArray(data)) return null;
  return keep(
    data.map((job) => {
      const location = textAt(job, "location", "name") || textAt(job, "location");
      return posting(textAt(job, "name"), textAt(job, "url"), location, textAt(job, "published_date"), "", boolPath(job, "location", "is_remote"));
    }),
  );
}

export function parsePersonio(xml: string, slug: string): PmPosting[] | null {
  if (!/<position[\s>]/i.test(xml)) return null;
  return keep(
    xml.split(/<position[\s>]/i).slice(1).map((block) => {
      const id = xmlValue(block, "id");
      const descriptions = [...block.matchAll(/<value>([\s\S]*?)<\/value>/gi)].map((match) => htmlToText(xmlValueText(match[1] ?? "")));
      return posting(
        xmlValue(block, "name"),
        id ? `https://${slug}.jobs.personio.de/job/${id}` : "",
        xmlValue(block, "office"),
        xmlValue(block, "createdAt"),
        descriptions.join(" "),
      );
    }),
  );
}

export function parseJazz(xml: string, slug: string): PmPosting[] | null {
  if (!/<job[\s>]/i.test(xml)) return null;
  return keep(
    xml.split(/<job[\s>]/i).slice(1).map((block) => {
      const id = xmlValue(block, "id");
      return posting(
        xmlValue(block, "title"),
        xmlValue(block, "url") || xmlValue(block, "link") || (id ? `https://${slug}.applytojob.com/apply/${id}` : ""),
        [xmlValue(block, "city"), xmlValue(block, "state")].filter(Boolean).join(", ") || xmlValue(block, "location"),
        null,
        htmlToText(xmlValue(block, "description")),
      );
    }),
  );
}

export function parsePinpoint(data: unknown): PmPosting[] | null {
  const jobs = Array.isArray(data) ? data : arrayAt(data, "data") ?? arrayAt(data, "postings");
  if (!jobs) return null;
  return keep(
    jobs.map((job) =>
      posting(
        textAt(job, "title"),
        textAt(job, "url"),
        textAt(job, "location", "name") || textAt(job, "location_name") || textAt(job, "location"),
        textAt(job, "published_at") || textAt(job, "deadline_at"),
        htmlToText([textAt(job, "description"), textAt(job, "key_responsibilities")].filter(Boolean).join(" ")),
      ),
    ),
  );
}

export function parseTeamtailor(data: unknown): PmPosting[] | null {
  const jobs = arrayAt(data, "jobs") ?? arrayAt(data, "items") ?? (Array.isArray(data) ? data : null);
  if (!jobs) return null;
  return keep(
    jobs.map((job) =>
      posting(
        textAt(job, "title"),
        textAt(job, "url") || textAt(job, "urls", "show") || textAt(job, "link"),
        textAt(job, "location") || textAt(job, "location", "name"),
        textAt(job, "published_at") || textAt(job, "created_at"),
        htmlToText(textAt(job, "content_html") || textAt(job, "body") || textAt(job, "description")),
      ),
    ),
  );
}

export function parseGem(data: unknown): PmPosting[] | null {
  const jobs = Array.isArray(data) ? data : arrayAt(data, "job_posts") ?? arrayAt(data, "jobs") ?? arrayAt(data, "data");
  if (!jobs) return null;
  return keep(
    jobs.map((job) =>
      posting(
        textAt(job, "title") || textAt(job, "name"),
        textAt(job, "url") || textAt(job, "job_url") || textAt(job, "absolute_url"),
        textAt(job, "location", "name") || textAt(job, "location"),
        textAt(job, "first_published_at") || textAt(job, "published_at"),
        htmlToText(textAt(job, "content") || textAt(job, "description") || textAt(job, "content_html")),
      ),
    ),
  );
}

export function parseRippling(data: unknown): PmPosting[] | null {
  const jobs = arrayAt(data, "items") ?? arrayAt(data, "jobs");
  if (!jobs) return null;
  return keep(
    jobs.map((job) =>
      posting(
        textAt(job, "title") || textAt(job, "name"),
        textAt(job, "url") || textAt(job, "jobUrl"),
        textAt(job, "location") || textAt(job, "locations", "0", "name"),
        textAt(job, "publishedAt") || textAt(job, "createdAt"),
        htmlToText(textAt(job, "description")),
      ),
    ),
  );
}

export function parseWorkday(data: unknown, host: string): PmPosting[] | null {
  const jobs = arrayAt(data, "jobPostings");
  if (!jobs) return null;
  return keep(
    jobs.map((job) => {
      const path = textAt(job, "externalPath");
      return posting(textAt(job, "title"), path ? `https://${host}${path}` : "", textAt(job, "locationsText"), textAt(job, "postedOn"));
    }),
  );
}

export function workdayParts(slug: string): { host: string; tenant: string; site: string } | null {
  const match = slug.match(/^([a-z0-9_-]+)\.(wd\d+)\.myworkdayjobs\.com\/([A-Za-z0-9_-]+)$/i);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  return { tenant: match[1], host: `${match[1]}.${match[2]}.myworkdayjobs.com`, site: match[3] };
}

function jobsFromJsonLd(html: string): PmPosting[] {
  const found: PmPosting[] = [];
  const scripts = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const script of scripts) {
    try {
      walkLd(JSON.parse(script[1] ?? ""), found);
    } catch {
      continue;
    }
  }
  return found;
}

function walkLd(node: unknown, found: PmPosting[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) walkLd(item, found);
    return;
  }
  const record = node as Record<string, unknown>;
  const type = record["@type"];
  const types = Array.isArray(type) ? type.map(String) : [String(type ?? "")];
  if (types.some((item) => item.toLowerCase() === "jobposting")) {
    const place = record.jobLocation;
    const location = locationFromLd(place);
    const item = posting(
      String(record.title ?? ""),
      String(record.url ?? record.directApply ?? ""),
      location,
      String(record.datePosted ?? ""),
      htmlToText(String(record.description ?? "")),
      record.jobLocationType === "TELECOMMUTE",
    );
    if (item) found.push(item);
  }
  for (const value of Object.values(record)) walkLd(value, found);
}

function locationFromLd(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const first = Array.isArray(value) ? value[0] : value;
  if (!first || typeof first !== "object") return null;
  const address = (first as { address?: unknown }).address;
  if (!address || typeof address !== "object") return null;
  const place = address as { addressLocality?: unknown; addressRegion?: unknown; addressCountry?: unknown };
  const parts = [place.addressLocality, place.addressRegion, place.addressCountry].filter((item) => typeof item === "string");
  return parts.length ? parts.join(", ") : null;
}

function boardInText(text: string): FoundBoard | null {
  const found: { index: number; board: FoundBoard }[] = [];
  const workday = text.match(/([a-z0-9_-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/i);
  if (workday?.[1] && workday[2] && workday[3] && workday.index != null && !/^(wday|assets)$/i.test(workday[3])) {
    found.push({ index: workday.index, board: { board: "workday", slug: `${workday[1]}.${workday[2]}.myworkdayjobs.com/${workday[3]}` } });
  }
  const patterns: Array<{ board: FoundBoard["board"]; re: RegExp; reject?: RegExp }> = [
    { board: "greenhouse", re: /(?:boards|job-boards)\.greenhouse\.io\/([a-z0-9_-]+)/i, reject: /^(embed|job_board|js|static)$/i },
    { board: "greenhouse", re: /greenhouse\.io\/embed\/job_board(?:\/js)?\?[^"'<>\s]*\bfor=([a-z0-9_-]+)/i },
    { board: "lever", re: /jobs(?:\.eu)?\.lever\.co\/([a-z0-9_-]+)/i },
    { board: "lever", re: /api(?:\.eu)?\.lever\.co\/v0\/postings\/([a-z0-9_-]+)/i },
    { board: "ashby", re: /jobs\.ashbyhq\.com\/([a-z0-9_-]+)/i },
    { board: "ashby", re: /api\.ashbyhq\.com\/posting-api\/job-board\/([a-z0-9_-]+)/i },
    { board: "workable", re: /(?:apply|jobs)\.workable\.com\/([a-z0-9_-]+)/i, reject: /^(api|j|widget)$/i },
    { board: "smartrecruiters", re: /(?:jobs|careers)\.smartrecruiters\.com\/([A-Za-z0-9_-]+)/i },
    { board: "bamboohr", re: /([a-z0-9-]+)\.bamboohr\.com/i, reject: /^www$/i },
    { board: "breezy", re: /([a-z0-9-]+)\.breezy\.hr/i, reject: /^(www|app|embed)$/i },
    { board: "recruitee", re: /([a-z0-9-]+)\.recruitee\.com/i, reject: /^www$/i },
    { board: "personio", re: /([a-z0-9-]+)\.jobs\.personio\.(?:de|com)/i, reject: /^www$/i },
    { board: "jazzhr", re: /([a-z0-9-]+)\.applytojob\.com/i, reject: /^www$/i },
    { board: "jazzhr", re: /app\.jazz\.co\/feeds\/export\/jobs\/([a-z0-9-]+)/i },
    { board: "pinpoint", re: /([a-z0-9-]+)\.pinpointhq\.com/i, reject: /^(www|api|cdn)$/i },
    { board: "teamtailor", re: /([a-z0-9-]+)\.teamtailor\.com/i, reject: /^(www|api|career|cdn)$/i },
    { board: "rippling", re: /ats\.rippling\.com\/([a-z0-9_-]+)\/jobs/i, reject: /^(api|jobs)$/i },
    { board: "rippling", re: /ats\.rippling\.com\/([a-z0-9_-]+)/i, reject: /^(api|jobs)$/i },
    { board: "rippling", re: /api\.rippling\.com\/platform\/api\/ats\/v\d+\/board\/([a-z0-9_-]+)/i },
    { board: "gem", re: /jobs\.gem\.com\/([a-z0-9_-]+)/i, reject: /^(api|jobs)$/i },
    { board: "dover", re: /(?:app|jobs)\.dover\.(?:com|io)\/([a-z0-9_-]+)/i, reject: /^(api|jobs|careers)$/i },
    { board: "jobvite", re: /jobs\.jobvite\.com\/([a-z0-9_-]+)/i, reject: /^(api|jobs|js)$/i },
    { board: "icims", re: /(?:https?:\/\/)?(?:careers-)?([a-z0-9-]+)\.icims\.com/i, reject: /^(www|login|careers)$/i },
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern.re);
    const slug = match?.[1];
    if (!slug || match?.index == null || pattern.reject?.test(slug)) continue;
    if (pattern.board === "greenhouse" && slug === "embed") continue;
    let board: FoundBoard = { board: pattern.board, slug };
    if (pattern.board === "lever" && /(?:jobs|api)\.eu\.lever\.co\/([a-z0-9_-]+)/i.test(text.slice(match.index, match.index + 80))) {
      const eu = text.slice(match.index, match.index + 80).match(/(?:jobs|api)\.eu\.lever\.co\/([a-z0-9_-]+)/i);
      board = { board: "lever", slug: `eu:${eu?.[1] ?? slug}` };
    }
    found.push({ index: match.index, board });
  }
  found.sort((left, right) => left.index - right.index);
  return found[0]?.board ?? null;
}

function anchors(html: string): { href: string; text: string }[] {
  const found: { href: string; text: string }[] = [];
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(match[1] ?? "", "href");
    if (!href) continue;
    found.push({ href, text: (match[2] ?? "").replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li|h[1-6]|span)>/gi, "\n").replace(/<[^>]+>/g, " ") });
  }
  return found;
}

function attr(source: string, name: string): string | null {
  const match = source.match(new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
}

function resolve(href: string, base: string): string | null {
  const value = href.trim();
  if (!value || value.startsWith("#") || value.startsWith("mailto:") || value.startsWith("javascript:")) return null;
  try {
    const url = new URL(value, abs(base));
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function abs(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return "";
  }
}

function remoteOf(location: string | null, flag?: boolean | null): "yes" | "no" | null {
  if (flag === true || (location && /remote/i.test(location))) return "yes";
  if (location) return "no";
  return null;
}

function isoDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function dedupePostings(items: PmPosting[]): PmPosting[] {
  const seen = new Set<string>();
  const next: PmPosting[] = [];
  for (const item of items) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    next.push(item);
  }
  return next;
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

function keep(items: Array<PmPosting | null>): PmPosting[] {
  return dedupePostings(items.filter((item): item is PmPosting => item != null));
}

function arrayAt(data: unknown, key: string): unknown[] | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const value = (data as Record<string, unknown>)[key];
  return Array.isArray(value) ? value : null;
}

function textAt(data: unknown, ...path: string[]): string {
  let current = data;
  for (const key of path) {
    if (!current || typeof current !== "object") return "";
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "string" || typeof current === "number" ? String(current) : "";
}

function boolAt(data: unknown, key: string): boolean | null {
  if (!data || typeof data !== "object") return null;
  const value = (data as Record<string, unknown>)[key];
  return typeof value === "boolean" ? value : null;
}

function boolPath(data: unknown, ...path: string[]): boolean | null {
  let current = data;
  for (const key of path) {
    if (!current || typeof current !== "object") return null;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "boolean" ? current : null;
}

const BOARD_URL_RE =
  /https?:\/\/[a-z0-9.-]+\.(?:breezy\.hr|bamboohr\.com|recruitee\.com|pinpointhq\.com|teamtailor\.com|applytojob\.com|jobvite\.com|icims\.com|greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|myworkdayjobs\.com)(?:\/[^"'\\\s<]*)?|https?:\/\/jobs\.gem\.com\/[a-z0-9_-]+|https?:\/\/(?:app|jobs)\.dover\.(?:com|io)\/[a-z0-9_-]+|https?:\/\/ats\.rippling\.com\/[a-z0-9_-]+\/jobs|https?:\/\/[a-z0-9-]+\.jobs\.personio\.(?:de|com)(?:\/[^"'\\\s<]*)?|https?:\/\/app\.jazz\.co\/feeds\/export\/jobs\/[a-z0-9-]+/gi;

function worthHop(href: string, text: string, pageUrl: string): boolean {
  if (!isHopLabel(text)) return false;
  if (!sameHost(href, pageUrl)) return true;
  return CAREER_PATH.test(pathOf(href));
}

function sameHost(left: string, right: string): boolean {
  try {
    return new URL(left).hostname.replace(/^www\./, "") === new URL(right).hostname.replace(/^www\./, "");
  } catch {
    return false;
  }
}

function isHopLabel(text: string): boolean {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 0 && clean.length <= 40 && HOP_LABEL.test(clean);
}

function widgetUrls(html: string, pageUrl: string): { href: string; tag: string; text: string }[] {
  const found: { href: string; tag: string; text: string }[] = [];
  for (const match of html.matchAll(/<(iframe|script)\b([^>]*)>/gi)) {
    const href = resolve(attr(match[2] ?? "", "src") ?? "", pageUrl);
    if (href) found.push({ href, tag: (match[1] ?? "").toLowerCase(), text: "" });
  }
  for (const match of html.matchAll(/<(button|form)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const attrs = match[2] ?? "";
    const href = resolve(
      attr(attrs, "data-href") || attr(attrs, "data-url") || attr(attrs, "data-link") || attr(attrs, "action") || "",
      pageUrl,
    );
    if (!href) continue;
    const text = (match[3] ?? "").replace(/<[^>]+>/g, " ");
    found.push({ href, tag: (match[1] ?? "").toLowerCase(), text });
  }
  return found;
}

function boardFirst(left: string, right: string): number {
  return boardRank(left) - boardRank(right);
}

function boardRank(value: string): number {
  try {
    const path = new URL(value).pathname.replace(/\/$/, "");
    if (!path || path === "/") return 0;
    if (/\/embed|\/js|\/json/i.test(path)) return 2;
    return 1;
  } catch {
    return 3;
  }
}

function sameDocument(left: string, right: string): boolean {
  try {
    const a = new URL(left);
    const b = new URL(right);
    return a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "") && a.pathname.replace(/\/$/, "") === b.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
}

function shortUrl(value: string): string {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./i, "");
    const path = url.pathname.replace(/\/$/, "");
    return `${host}${path}`;
  } catch {
    return "";
  }
}

function xmlValue(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return match?.[1] ? xmlValueText(match[1]) : "";
}

function xmlValueText(value: string): string {
  return decode(value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function decode(value: string): string {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}
