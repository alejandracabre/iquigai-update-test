const DEFAULT_RELOAD_WINDOW_MS = 15_000;

export function isStaleServerAction(error: { name?: string; message?: string }): boolean {
  const name = error.name ?? "";
  const message = error.message ?? "";
  if (name === "UnrecognizedActionError") return true;
  const text = `${name} ${message}`;
  return (
    /failed to find server action/i.test(text) ||
    /was not found on the server/i.test(text) ||
    text.includes("failed-to-find-server-action")
  );
}

export function shouldReloadStaleLogin(now: number, previous: number | null, windowMs = DEFAULT_RELOAD_WINDOW_MS): boolean {
  if (previous === null || !Number.isFinite(previous)) return true;
  return now - previous >= windowMs;
}
