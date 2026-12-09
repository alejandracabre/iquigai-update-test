export function anthropicApiKey(value = process.env.ANTHROPIC_API_KEY): string | null {
  if (!value) return null;
  const token = value
    .split(/[\s"'`]+/)
    .map((part) => part.replace(/^Bearer\s+/i, ""))
    .find((part) => part.startsWith("sk-ant-"));
  return token || null;
}

export { redactSecret } from "@/lib/redact";
