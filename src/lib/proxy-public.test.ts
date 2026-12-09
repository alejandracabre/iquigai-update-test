import assert from "node:assert/strict";
import test from "node:test";
import { GET as authorizationServer } from "../app/.well-known/oauth-authorization-server/route";
import { GET as protectedResource } from "../app/.well-known/oauth-protected-resource/route";
import { rootDiscoveryPaths, rootDiscoveryRewrites, rootDiscoveryTarget } from "./root-discovery";
import { skipsCrmSession } from "./proxy-public";

const base = "/crm";

test("MCP and discovery skip the CRM login redirect", () => {
  for (const path of [
    "/api/mcp",
    "/api/mcp/",
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-authorization-server",
    "/api/oauth/token",
    "/api/oauth/register",
    "/oauth/authorize",
    "/crm/api/mcp",
    "/crm/.well-known/oauth-protected-resource",
    "/crm/.well-known/oauth-authorization-server/crm",
    ...rootDiscoveryPaths("/crm"),
  ]) {
    assert.equal(skipsCrmSession(path, base), true, path);
  }
});

test("root discovery paths return the sign-in metadata", async () => {
  const publicUrl = "https://crm-demo.example.com/crm";
  const previous = process.env.CRM_PUBLIC_URL;
  process.env.CRM_PUBLIC_URL = publicUrl;
  try {
    const rewrites = rootDiscoveryRewrites(publicUrl);
    assert.deepEqual(
      rewrites.map((rule) => rule.source),
      rootDiscoveryPaths("/crm"),
    );
    for (const rule of rewrites) {
      assert.equal(rule.basePath, false);
      assert.equal(rule.destination.startsWith("https://"), true);
      assert.equal(skipsCrmSession(rule.source, "/crm"), true, rule.source);
      const target = rootDiscoveryTarget(rule.source, "/crm");
      assert.equal(rule.destination, `https://crm-demo.example.com${target}`);
      const signIn = target?.endsWith("/oauth-authorization-server") === true;
      const response = signIn ? authorizationServer() : protectedResource();
      assert.equal(response.status, 200, rule.source);
      const body = await response.json();
      if (signIn) {
        assert.equal(body.issuer, publicUrl, rule.source);
        assert.equal(String(body.registration_endpoint).endsWith("/crm/api/oauth/register"), true, rule.source);
      } else {
        assert.deepEqual(body.authorization_servers, [publicUrl], rule.source);
        assert.equal(String(body.resource).endsWith("/crm/api/mcp"), true, rule.source);
      }
    }
  } finally {
    if (previous === undefined) delete process.env.CRM_PUBLIC_URL;
    else process.env.CRM_PUBLIC_URL = previous;
  }
});

test("root discovery rewrites stay off without a public URL and cannot loop", () => {
  assert.deepEqual(rootDiscoveryRewrites(undefined), []);
  assert.deepEqual(rootDiscoveryRewrites(""), []);
  assert.deepEqual(rootDiscoveryRewrites("   "), []);
  assert.deepEqual(rootDiscoveryRewrites("not a url"), []);
  assert.deepEqual(rootDiscoveryRewrites("https://crm-demo.example.com"), []);
  const rules = rootDiscoveryRewrites("https://crm-demo.example.com/crm");
  const sources = new Set(rules.map((rule) => rule.source));
  assert.equal(rules.length, 4);
  for (const rule of rules) {
    const path = new URL(rule.destination).pathname;
    assert.equal(sources.has(path), false, rule.destination);
    assert.equal(rootDiscoveryTarget(path, "/crm"), null, path);
    assert.equal(path.startsWith("/crm/.well-known/"), true, path);
  }
});

test("the board and settings still require a session", () => {
  assert.equal(skipsCrmSession("/", base), false);
  assert.equal(skipsCrmSession("/settings", base), false);
  assert.equal(skipsCrmSession("/crm", base), false);
  assert.equal(skipsCrmSession("/crm/settings", base), false);
});
