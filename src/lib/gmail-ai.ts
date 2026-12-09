import Anthropic from "@anthropic-ai/sdk";
import { addUsageInto, usageFromApi, type ModelUsage } from "@/lib/ai-prices";
import { clampMessage } from "@/lib/drafts";
import { parseClassification, plainVoice, type ClassifiedMail, type MailView } from "@/lib/gmail-plan";
import { anthropicApiKey, redactSecret } from "@/lib/anthropic-key";
import { plainSyncError } from "@/lib/sync-error";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

const SORT_SYSTEM = `You sort one email for a personal CRM. Reply with JSON only, no markdown:
{"category":"recruiter_outreach","company":"","role":"","interviewDate":"","interviewer":""}
category is one of recruiter_outreach, interview_invite, rejection, reply, fractional_lead, other.
recruiter_outreach: a recruiter or company starting a job conversation.
interview_invite: they propose or confirm an interview.
rejection: they decline an application or close the role.
reply: an ongoing conversation that is not an interview and not a rejection.
fractional_lead: someone asking about fractional product work, consulting, or a contract.
other: newsletters, receipts, personal mail, and automated noise.
company is the employer when both an employer and an agency appear. interviewDate is YYYY-MM-DD or empty.`;

export function emailVoiceSystem(ownerName = ""): string {
  const name = ownerName.trim();
  const voice = name ? `${name}'s voice` : "a neutral voice";
  return `Write an email body in ${voice}: short, warm, direct, 3 to 6 sentences. Use the same language as the incoming message (English, French, or Spanish). No em dashes. No fluff. Do not say the message was generated. Return only the email body.`;
}

export async function classifyMail(thread: MailView, bucket?: ModelUsage): Promise<ClassifiedMail> {
  const result = await complete(
    SORT_SYSTEM,
    [`From: ${thread.fromName} <${thread.fromEmail}>`, `Subject: ${thread.subject}`, "", thread.body || thread.snippet].join("\n"),
  );
  if (bucket) addUsageInto(bucket, result.usage);
  return parseClassification(result.text);
}

export async function writeMailDraft(input: {
  kind: "reply" | "follow_up" | "thank_you";
  company: string;
  role: string | null;
  notes: string | null;
  why: string | null;
  excerpt: string | null;
}): Promise<string> {
  const kind =
    input.kind === "thank_you" ? "a thank-you after a conversation" : input.kind === "follow_up" ? "a follow-up" : "a reply";
  const lines = [
    `Write ${kind}.`,
    `Company: ${input.company}`,
    input.role ? `Role: ${input.role}` : null,
    input.why ? `Why this is due: ${input.why}` : null,
    input.notes ? `Notes: ${input.notes.slice(0, 800)}` : null,
    input.excerpt ? `Thread:\n${input.excerpt.slice(0, 2000)}` : "There is no thread yet. Write a short new note.",
  ].filter((line): line is string => Boolean(line));
  return plainVoice((await complete(emailVoiceSystem(await ownerVoiceName()), lines.join("\n"))).text);
}

export function firstTouchSystem(ownerName = ""): string {
  const name = ownerName.trim();
  const voice = name ? `${name}'s voice` : "a neutral voice";
  return `Write a LinkedIn message in ${voice}. Under 300 characters. Warm and direct. Name the role and one specific reason for interest. Ask for one small thing: a 15-minute chat or a referral. No em dashes. No hashtags. Do not say the message was generated. Return only the message.`;
}

async function ownerVoiceName(): Promise<string> {
  const { loadGeneralSettings } = await import("@/lib/general-settings");
  return (await loadGeneralSettings()).ownerVoiceName;
}

export async function writeFirstTouch(input: {
  company: string;
  role: string | null;
  notes: string | null;
  contactName: string | null;
}): Promise<{ text: string; usage: ModelUsage }> {
  const lines = [
    `Company: ${input.company}`,
    input.role ? `Role: ${input.role}` : "Role: an open product role",
    input.contactName ? `Write to: ${input.contactName}` : "No contact yet. Ask for a referral or a short chat.",
    input.notes ? `Why this company: ${input.notes.slice(0, 500)}` : "Pick one concrete reason from the role and the company.",
  ];
  const result = await complete(firstTouchSystem(await ownerVoiceName()), lines.join("\n"), 180);
  return { text: clampMessage(plainVoice(result.text)), usage: result.usage };
}

export async function checkAi(): Promise<void> {
  await complete("Reply with the word OK.", "OK", 16);
}

async function complete(system: string, user: string, maxTokens = 700): Promise<{ text: string; usage: ModelUsage }> {
  const apiKey = anthropicApiKey();
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  try {
    const client = new Anthropic({ apiKey });
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    });
    const block = response.content.find((item) => item.type === "text");
    return { text: block && block.type === "text" ? block.text : "", usage: usageFromApi(response.usage) };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    console.error(`mail ai: ${redactSecret(detail).slice(0, 300)}`);
    throw new Error(plainSyncError(error));
  }
}
