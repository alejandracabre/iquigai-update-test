import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GOOGLE_SCOPES, googleAuthUrl, googleRedirectUri } from "./google";
import { loginRedirect, settingsRedirect } from "./google-flow";
import { openSeal, seal } from "./seal";

function restoreEnv(key: "CRM_PUBLIC_URL" | "CRM_ALLOWED_ORIGINS", value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

test("Google consent is read, draft, label, and calendar only", () => {
  assert.deepEqual(GOOGLE_SCOPES, [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.compose",
    "https://www.googleapis.com/auth/gmail.labels",
    "https://www.googleapis.com/auth/calendar.events",
  ]);
  for (const scope of GOOGLE_SCOPES) assert.equal(scope.endsWith(".send"), false);
});

test("the callback is the public site, localhost, or a configured preview", () => {
  const previousUrl = process.env.CRM_PUBLIC_URL;
  const previousOrigins = process.env.CRM_ALLOWED_ORIGINS;
  process.env.CRM_PUBLIC_URL = "https://example.com/crm";
  process.env.CRM_ALLOWED_ORIGINS = "example.com,www.example.com,example-crm.vercel.app";
  try {
    assert.equal(
      googleRedirectUri({ host: "example-crm.vercel.app", forwardedHost: "www.example.com" }),
      "https://example.com/crm/api/google/callback",
    );
    assert.equal(
      googleRedirectUri({ host: "localhost:3000", forwardedHost: null }),
      "http://localhost:3000/crm/api/google/callback",
    );
    assert.equal(
      googleRedirectUri({ host: "example-crm-git-demo.vercel.app", forwardedHost: null }),
      "https://example-crm-git-demo.vercel.app/crm/api/google/callback",
    );
    assert.equal(googleRedirectUri({ host: "evil.example", forwardedHost: null }), null);
    assert.equal(googleRedirectUri({ host: "not-example.vercel.app", forwardedHost: null }), null);
  } finally {
    restoreEnv("CRM_PUBLIC_URL", previousUrl);
    restoreEnv("CRM_ALLOWED_ORIGINS", previousOrigins);
  }
});

test("a finished post sends the browser to the next page with GET", () => {
  const request = new NextRequest("https://crm.example.com/crm/api/google/calendar-sync", { method: "POST" });
  const settings = settingsRedirect(request, "calendar");
  assert.equal(settings.status, 303);
  assert.equal(settings.headers.get("location"), "https://crm.example.com/crm/settings?google=calendar");
  const login = loginRedirect(request);
  assert.equal(login.status, 303);
  assert.equal(login.headers.get("location"), "https://crm.example.com/crm/login");
});

test("auth url asks for offline access and carries the state", () => {
  const url = new URL(googleAuthUrl("https://example.com/crm/api/google/callback", "abc", "client"));
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("prompt"), "consent");
  assert.equal(url.searchParams.get("state"), "abc");
  assert.equal(url.searchParams.get("redirect_uri"), "https://example.com/crm/api/google/callback");
});

test("sealed tokens round trip and do not keep the original text", () => {
  const secret = "test-secret";
  const sealed = seal("refresh-token", secret);
  assert.equal(sealed.startsWith("enc:v1:"), true);
  assert.equal(sealed.includes("refresh-token"), false);
  assert.equal(openSeal(sealed, secret), "refresh-token");
  assert.throws(() => openSeal(sealed, "other-secret"));
});
