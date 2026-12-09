export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { installRedactedConsole } = await import("@/lib/redact");
  installRedactedConsole();
}
