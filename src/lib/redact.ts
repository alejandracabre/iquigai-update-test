const SECRET_FIELD = /authorization|cookie|api[-_]?key|token|secret|password|headers/i;

export function redactSecret(value: string): string {
  return value
    .replace(/postgres(?:ql)?:\/\/[^\s'")]+/gi, "postgres://[redacted]")
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, "[key]")
    .replace(/GOCSPX-[A-Za-z0-9_-]+/g, "[secret]")
    .replace(/[ \t]*\n[ \t]*/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/Bearer\s+\S+/gi, "Bearer [token]")
    .trim();
}

export function scrubLog(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactSecret(value);
  if (value instanceof Error) {
    const copy = new Error(redactSecret(value.message));
    copy.name = value.name;
    if (value.stack) copy.stack = redactSecret(value.stack);
    return copy;
  }
  if (typeof value !== "object" || value === null || depth > 5) return value;
  if (Array.isArray(value)) return value.map((item) => scrubLog(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRET_FIELD.test(key) ? "[redacted]" : scrubLog(item, depth + 1);
  }
  return out;
}

let consoleScrubbed = false;

export function installRedactedConsole() {
  if (consoleScrubbed) return;
  consoleScrubbed = true;
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      original(...args.map((arg) => scrubLog(arg)));
    };
  }
}
