import { crmBrand } from "@/lib/config";
import { PREVIEW_READ_ONLY } from "@/lib/database-host";

// Production builds hide server error text, so on a read-only preview a
// refused save would show a generic error. Say why instead.
export function errorText(caught: unknown, fallback: string): string {
  return visibleErrorText(caught, fallback, crmBrand().readOnly);
}

// In production, an error thrown by a server action reaches the browser as
// "Minified React error #441" (or "An error occurred in the Server Components
// render"), with the real message only in the server logs. Never show that.
// Show the plain fallback and the digest, which is the id the server log
// prints next to the real error.
export function visibleErrorText(caught: unknown, fallback: string, readOnly: boolean): string {
  if (readOnly) return PREVIEW_READ_ONLY;
  if (!(caught instanceof Error) || !caught.message) return fallback;
  if (!isHiddenServerError(caught.message)) return caught.message;
  const digest = (caught as Error & { digest?: unknown }).digest;
  return typeof digest === "string" && digest.trim() ? `${fallback} Error ref ${digest.trim()}.` : fallback;
}

export function isHiddenServerError(message: string): boolean {
  return /Minified React error #\d+|react\.dev\/errors\/\d+|An error occurred in the Server Components render/i.test(message);
}
