import { redactSecret } from "@/lib/redact";

const PLAIN = new Set([
  "AI key missing",
  "AI key was rejected",
  "AI model was not found",
  "AI is busy, try again",
  "Google is not connected",
  "This database is production. Use the Neon dev branch.",
  "Gmail took too long, try again",
  "Calendar took too long, try again",
  "Gmail could not be read, try again",
  "Calendar sync did not finish. Try again.",
  "Mail sync did not finish. Try again.",
  "Google could not be reached. Try again.",
  "Calendar access was not granted. Connect Google again.",
  "Google sign-in expired. Reconnect Google.",
  "The AI key has an extra line in it. Paste the key on its own.",
]);

export function plainSyncError(error: unknown, area: "mail" | "calendar" | "google" = "mail"): string {
  const message = error instanceof Error ? error.message : "";
  if (PLAIN.has(message)) return message;
  const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
  const text = `${status} ${message}`.toLowerCase();
  if (text.includes("ai key missing") || text.includes("anthropic_api_key is not set")) return "AI key missing";
  if (status === 401 || text.includes("invalid x-api-key") || text.includes("authentication_error")) return "AI key was rejected";
  if (status === 404 && text.includes("model")) return "AI model was not found";
  if (status === 429 || text.includes("rate limit")) return "AI is busy, try again";
  if (text.includes("calendar access was not granted")) return "Calendar access was not granted. Connect Google again.";
  if (text.includes("not connected") || text.includes("google is not configured")) return "Google is not connected";
  if (text.includes("production")) return "This database is production. Use the Neon dev branch.";
  if (text.includes("timed out") || text.includes("timeout") || text.includes("aborted")) {
    return area === "calendar" ? "Calendar took too long, try again" : "Gmail took too long, try again";
  }
  if (area === "calendar") return "Calendar sync did not finish. Try again.";
  if (area === "google") return "Google could not be reached. Try again.";
  if (text.includes("invalid header value") || text.includes("headers.append")) {
    return "The AI key has an extra line in it. Paste the key on its own.";
  }
  if (text.includes("gmail")) return "Gmail could not be read, try again";
  return "Mail sync did not finish. Try again.";
}

export function plainActionError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  const line = redactSecret(message).split("\n")[0] ?? "";
  if (!line || line.length > 180 || secretLeft(line)) return fallback;
  return line;
}

export function plainEnrichError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
  const text = `${status} ${message}`.toLowerCase();
  if (status === 504 || text.includes("function_invocation_timeout") || text.includes("task timed out")) return "Vercel timeout";
  if (text.includes("timed out") || text.includes("timeout") || text.includes("aborted") || text.includes("took too long")) return "Took too long, try again";
  const plain = plainSyncError(error);
  if (plain !== "Mail sync did not finish. Try again." && plain !== "Gmail could not be read, try again" && plain !== "Gmail took too long, try again") {
    return plain;
  }
  const quoted = message.match(/"message"\s*:\s*"([^"]{1,160})"/)?.[1];
  const line = redactSecret(quoted || message.split("\n")[0] || "");
  if (line && line.length <= 160 && !secretLeft(line)) return line;
  return "Enrichment did not finish. Try again.";
}

function secretLeft(value: string): boolean {
  return /postgres:\/\/|sk-ant-|GOCSPX-|api[_-]?key|password|Bearer\s+(?!\[token\])/i.test(value);
}
