const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>]+/gi;

export function safeHref(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  const candidate = /^https?:\/\//i.test(text) ? text : text.startsWith("www.") ? `https://${text}` : "";
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function linkParts(value: string): { text: string; href: string | null }[] {
  const parts: { text: string; href: string | null }[] = [];
  const pattern = new RegExp(URL_PATTERN.source, "gi");
  let cursor = 0;
  for (const match of value.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) parts.push({ text: value.slice(cursor, start), href: null });
    const raw = match[0] ?? "";
    const trimmed = raw.replace(/[),.;:]+$/, "");
    const href = safeHref(trimmed);
    if (!href) {
      parts.push({ text: raw, href: null });
    } else {
      parts.push({ text: trimmed, href });
      if (trimmed.length < raw.length) parts.push({ text: raw.slice(trimmed.length), href: null });
    }
    cursor = start + raw.length;
  }
  if (cursor < value.length) parts.push({ text: value.slice(cursor), href: null });
  return parts.length ? parts : [{ text: value, href: null }];
}
