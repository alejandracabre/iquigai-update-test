"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { recordFailure, tooManyAttempts } from "@/lib/rate-limit";
import { fromPublicSite, publicPath } from "@/lib/public-url";
import { createSessionToken, safeEqual, sessionCookie, SESSION_COOKIE } from "@/lib/session";

export async function login(formData: FormData) {
  const next = safeNext(String(formData.get("next") ?? "/"));
  const password = String(formData.get("password") ?? "");
  const headerList = await headers();
  const expected = process.env.APP_PASSWORD;
  const secret = process.env.APP_SECRET;
  if (!expected || !secret) go(headerList, `/login?error=config&next=${encodeURIComponent(next)}`);

  const ip = clientIp(headerList);
  if (tooManyAttempts(ip)) go(headerList, `/login?error=rate&next=${encodeURIComponent(next)}`);
  if (!safeEqual(await digest(password), await digest(expected))) {
    recordFailure(ip);
    go(headerList, `/login?error=password&next=${encodeURIComponent(next)}`);
  }

  const cookie = sessionCookie(await createSessionToken(secret));
  const jar = await cookies();
  jar.set(cookie.name, cookie.value, cookie.options);
  go(headerList, next);
}

export async function logout() {
  const headerList = await headers();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/crm",
    maxAge: 0,
  });
  go(headerList, "/login");
}

function go(headerList: Headers, path: string): never {
  if (fromPublicSite(headerList.get("x-forwarded-host"))) redirect(publicPath(path));
  redirect(path);
}

function safeNext(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("://") || value.startsWith("/login")) return "/";
  return value;
}

function clientIp(headerList: Headers): string {
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headerList.get("x-real-ip") || "unknown";
}

async function digest(value: string): Promise<string> {
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
