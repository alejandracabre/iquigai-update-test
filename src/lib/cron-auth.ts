import { safeEqual } from "@/lib/session";

export function cronAuthorized(secret: string | undefined, authorization: string | null): boolean {
  if (!secret) return false;
  const header = authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!token) return false;
  return safeEqual(token, secret);
}
