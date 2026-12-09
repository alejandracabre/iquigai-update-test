import { assertPreviewWritable } from "@/lib/database-host";
import { plainVoice } from "@/lib/gmail-plan";

const GMAIL = "https://gmail.googleapis.com/gmail/v1";
const LABEL = "CRM";

export type LoadedThread = {
  id: string;
  fromEmail: string;
  fromName: string;
  subject: string;
  date: string;
  snippet: string;
  quote: string;
  body: string;
  replyTo: string;
  messageId: string | null;
  own: boolean;
};

type Header = { name?: string; value?: string };
type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[]; headers?: Header[] };
type Message = { id?: string; threadId?: string; payload?: Part; snippet?: string; internalDate?: string };

export async function gmailAddress(token: string): Promise<string> {
  const profile = await gmailFetch(token, "/users/me/profile");
  const email = profile?.emailAddress;
  if (typeof email !== "string" || !email.includes("@")) throw new Error("Gmail profile has no address");
  return email.toLowerCase();
}

export async function listThreadIds(token: string, query: string, limit = 200): Promise<string[]> {
  const ids: string[] = [];
  const seen = new Set<string>();
  let page = "";
  while (ids.length < limit) {
    const params = new URLSearchParams({ q: query, maxResults: "50" });
    if (page) params.set("pageToken", page);
    const listed = await gmailFetch(token, `/users/me/messages?${params}`);
    const messages = Array.isArray(listed?.messages) ? listed.messages : [];
    for (const message of messages) {
      const threadId = typeof message.threadId === "string" ? message.threadId : "";
      if (!threadId || seen.has(threadId)) continue;
      seen.add(threadId);
      ids.push(threadId);
      if (ids.length >= limit) break;
    }
    page = typeof listed?.nextPageToken === "string" ? listed.nextPageToken : "";
    if (!page || messages.length === 0) break;
  }
  return ids;
}

export async function loadThread(token: string, id: string, ownEmail: string): Promise<LoadedThread | null> {
  const thread = await gmailFetch(token, `/users/me/threads/${encodeURIComponent(id)}?format=full`);
  const messages = thread?.messages ?? [];
  if (!messages.length) return null;
  const inbound = messages.filter((message) => addressOf(header(message.payload?.headers, "from")).email !== ownEmail);
  const chosen = inbound[inbound.length - 1] ?? messages[messages.length - 1];
  const from = addressOf(header(chosen.payload?.headers, "from"));
  const reply = addressOf(header(chosen.payload?.headers, "reply-to"));
  const subject = header(messages[0]?.payload?.headers, "subject") || header(chosen.payload?.headers, "subject");
  const body = plainVoice(messageText(chosen.payload)).slice(0, 4000);
  const snippet = plainVoice(chosen.snippet || body).slice(0, 280);
  const date = messageDate(chosen.internalDate);
  return {
    id,
    fromEmail: from.email,
    fromName: from.name,
    subject: plainVoice(subject).slice(0, 180),
    date,
    snippet,
    quote: (body || snippet).slice(0, 280),
    body,
    replyTo: reply.email || from.email,
    messageId: header(chosen.payload?.headers, "message-id") || null,
    own: inbound.length === 0,
  };
}

export async function ensureCrmLabel(token: string): Promise<string | null> {
  const listed = await gmailFetch(token, "/users/me/labels");
  const labels = Array.isArray(listed?.labels) ? listed.labels : [];
  const found = labels.find((label) => label.name === LABEL && typeof label.id === "string");
  if (typeof found?.id === "string") return found.id;
  const created = await gmailFetch(token, "/users/me/labels", {
    method: "POST",
    body: { name: LABEL, labelListVisibility: "labelShow", messageListVisibility: "show" },
  });
  return typeof created?.id === "string" ? created.id : null;
}

export async function labelThread(token: string, threadId: string, labelId: string): Promise<void> {
  await gmailFetch(token, `/users/me/threads/${encodeURIComponent(threadId)}/modify`, {
    method: "POST",
    body: { addLabelIds: [labelId] },
  });
}

export function rawDraft(input: { from: string; to: string; subject: string; body: string; inReplyTo: string | null }): string {
  const headers = [
    `From: ${input.from}`,
    `To: ${input.to}`,
    `Subject: ${encodeSubject(plainVoice(input.subject) || "Hello")}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
  ];
  if (input.inReplyTo) {
    headers.push(`In-Reply-To: ${input.inReplyTo}`);
    headers.push(`References: ${input.inReplyTo}`);
  }
  return `${headers.join("\r\n")}\r\n\r\n${plainVoice(input.body).replace(/\r?\n/g, "\r\n")}`;
}

export async function createGmailDraft(
  token: string,
  input: { from: string; to: string; subject: string; body: string; threadId: string | null; inReplyTo: string | null },
): Promise<{ url: string; draftId: string }> {
  const raw = Buffer.from(rawDraft(input)).toString("base64url");
  const message: { raw: string; threadId?: string } = { raw };
  if (input.threadId) message.threadId = input.threadId;
  const created = await gmailFetch(token, "/users/me/drafts", { method: "POST", body: { message } });
  const messageId = typeof created?.message?.id === "string" ? created.message.id : "";
  const draftId = typeof created?.id === "string" ? created.id : "";
  if (!messageId || !draftId) throw new Error("Gmail did not save that draft");
  return { url: `https://mail.google.com/mail/u/0/#drafts?compose=${messageId}`, draftId };
}

export async function deleteGmailDraft(token: string, draftId: string): Promise<void> {
  await gmailFetch(token, `/users/me/drafts/${encodeURIComponent(draftId)}`, { method: "DELETE" });
}

type GmailJson = {
  emailAddress?: string;
  nextPageToken?: string;
  id?: string;
  messages?: Message[];
  labels?: { id?: string; name?: string }[];
  message?: { id?: string };
};

async function gmailFetch(token: string, path: string, init?: { method?: string; body?: unknown }): Promise<GmailJson | null> {
  if ((init?.method ?? "GET") !== "GET") assertPreviewWritable();
  const response = await fetch(`${GMAIL}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  if (!response.ok) throw new Error("Gmail request failed");
  if (response.status === 204) return null;
  return (await response.json()) as GmailJson;
}

function header(headers: Header[] | undefined, name: string): string {
  return headers?.find((item) => item.name?.toLowerCase() === name)?.value?.trim() ?? "";
}

function addressOf(value: string): { name: string; email: string } {
  const match = value.match(/^(.*)<([^>]+)>\s*$/);
  if (match) return { name: match[1].replace(/"/g, "").trim(), email: match[2].trim().toLowerCase() };
  return { name: "", email: value.trim().toLowerCase() };
}

function messageDate(internal: string | undefined): string {
  const millis = Number(internal);
  if (!Number.isFinite(millis) || millis <= 0) return new Date(0).toISOString();
  return new Date(millis).toISOString();
}

function messageText(part: Part | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) return decode(part.body.data);
  if (part.parts) {
    const plain = part.parts.map(messageText).find((text) => text.trim());
    if (plain) return plain;
  }
  if (part.mimeType === "text/html" && part.body?.data) return htmlText(decode(part.body.data));
  return "";
}

function decode(data: string): string {
  return Buffer.from(data, "base64url").toString("utf8");
}

function htmlText(value: string): string {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function encodeSubject(subject: string): string {
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`;
}

// The thread a reply answers. A thread that cannot be read (deleted, moved,
// or Gmail refused) gives null, so the draft is written as a new note
// instead of failing.
export async function threadForDraft(
  token: string,
  threadId: string,
  gmail: { address: typeof gmailAddress; load: typeof loadThread } = { address: gmailAddress, load: loadThread },
): Promise<{ excerpt: string | null; to: string; subject: string; inReplyTo: string | null } | null> {
  try {
    const me = await gmail.address(token);
    const thread = await gmail.load(token, threadId, me);
    if (!thread || thread.own) return null;
    return {
      excerpt: thread.body || thread.quote,
      to: thread.replyTo,
      subject: thread.subject.toLowerCase().startsWith("re:") ? thread.subject : `Re: ${thread.subject}`,
      inReplyTo: thread.messageId,
    };
  } catch (caught) {
    console.error("Draft reply: could not read the Gmail thread", threadId, caught instanceof Error ? caught.message : caught);
    return null;
  }
}
