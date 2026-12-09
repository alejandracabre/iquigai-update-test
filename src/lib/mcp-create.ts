import { linkedinKey, nameKey, siteKey } from "@/lib/duplicates";

export type CreateCard = {
  id: string;
  name: string;
  company: string | null;
  website: string | null;
  companyLinkedin: string | null;
  aliases: string[];
  stage: string;
  closedReason: string | null;
  disqualifiedAt: string | null;
  stageEnteredAt: string | null;
};

export type CreatePlan =
  | { action: "create" }
  | { action: "match_open"; card: CreateCard }
  | { action: "match_closed"; card: CreateCard };

export function planCreateRecord(
  input: { forceNew: boolean; company: string; website: string | null; linkedin: string | null },
  cards: CreateCard[],
): CreatePlan {
  if (input.forceNew) return { action: "create" };
  const wanted = identityKeys({
    name: input.company,
    company: input.company,
    website: input.website,
    companyLinkedin: input.linkedin,
    aliases: [],
  });
  if (wanted.size === 0) return { action: "create" };
  const hits = cards.filter((card) => sharesKey(wanted, identityKeys(card)));
  const open = hits.find((card) => !closedCard(card));
  if (open) return { action: "match_open", card: open };
  const closed = hits.find((card) => closedCard(card));
  if (closed) return { action: "match_closed", card: closed };
  return { action: "create" };
}

export function closedCard(card: Pick<CreateCard, "stage" | "disqualifiedAt">): boolean {
  return card.stage === "Discarded" || Boolean(card.disqualifiedAt);
}

function sharesKey(left: Set<string>, right: Set<string>): boolean {
  for (const key of left) if (right.has(key)) return true;
  return false;
}

function identityKeys(card: Pick<CreateCard, "name" | "company" | "website" | "companyLinkedin" | "aliases">): Set<string> {
  const keys = new Set<string>();
  function add(prefix: string, value: string | null) {
    if (value) keys.add(`${prefix}:${value}`);
  }
  add("name", nameKey(card.company));
  add("name", nameKey(card.name));
  add("site", siteKey(card.website));
  add("li", linkedinKey(card.companyLinkedin));
  for (const alias of card.aliases) {
    add("name", nameKey(alias));
    add("site", siteKey(alias));
    add("li", linkedinKey(alias));
  }
  return keys;
}
