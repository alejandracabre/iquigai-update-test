import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { calendarEvent } from "./calendar";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sendMethods = ["messages", "drafts"].map((name) => `${name}.send`);

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".next" || entry === "generated") continue;
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      found.push(...sourceFiles(full));
      continue;
    }
    if (/\.(ts|tsx|js|mjs)$/.test(entry)) found.push(full);
  }
  return found;
}

const files = [...sourceFiles(path.join(root, "src")), ...sourceFiles(path.join(root, "scripts"))];

test("the CRM never sends Gmail", () => {
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const method of sendMethods) {
      assert.equal(text.includes(method), false, path.relative(root, file));
    }
  }
});

test("calendar events have no guests and do not notify anyone", () => {
  const body: Record<string, unknown> = { summary: "Interview: North, Screening" };
  body.attendees = [{ email: "someone@example.com" }];
  const event = calendarEvent(body);
  assert.equal(event.sendUpdates, "none");
  assert.equal("attendees" in event.requestBody, false);

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.equal(/attendees\s*:/.test(text), false, path.relative(root, file));
    for (const match of text.matchAll(/sendUpdates\s*:\s*(["'][^"']+["'])/g)) {
      assert.equal(match[1], '"none"', path.relative(root, file));
    }
  }
});

test("web push is only sent to my own browsers", () => {
  const push = readFileSync(path.join(root, "src/lib/push.ts"), "utf8");
  assert.match(push, /pushSubscription\.findMany/);
  assert.doesNotMatch(push, /gmail|attendees|sendUpdates/i);
  for (const file of files) {
    if (file.endsWith(`${path.sep}push.ts`)) continue;
    const text = readFileSync(file, "utf8");
    assert.equal(/from\s+["']web-push["']/.test(text), false, path.relative(root, file));
  }
});
