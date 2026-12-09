import assert from "node:assert/strict";
import test from "node:test";
import { envGoogleCredentials, googleClientCheckResult, googleClientProblem } from "./google-client-rules";

const ID = "1234567890-example.apps.googleusercontent.com";
const SECRET = "GOCSPX-example-not-a-real-secret";

test("environment values win only when both are set", () => {
  assert.deepEqual(envGoogleCredentials({ GOOGLE_CLIENT_ID: ` ${ID} `, GOOGLE_CLIENT_SECRET: SECRET }), { clientId: ID, clientSecret: SECRET, source: "env" });
  assert.equal(envGoogleCredentials({ GOOGLE_CLIENT_ID: ID }), null);
  assert.equal(envGoogleCredentials({ GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: SECRET }), null);
});

test("pasted client values get a plain problem message", () => {
  assert.equal(googleClientProblem(ID, SECRET), null);
  assert.match(googleClientProblem("", SECRET) ?? "", /Paste both/);
  assert.match(googleClientProblem("my-client", SECRET) ?? "", /apps\.googleusercontent\.com/);
  assert.match(googleClientProblem(`${ID}\nmore`, SECRET) ?? "", /spaces or line breaks/);
  assert.match(googleClientProblem(ID, "short") ?? "", /too short/);
});

test("Google's answer to a made-up code says whether the client is right", () => {
  assert.equal(googleClientCheckResult(400, { error: "invalid_grant" }).ok, true);
  assert.match(googleClientCheckResult(401, { error: "invalid_client" }).detail, /rejected the Client ID or secret/);
  assert.match(googleClientCheckResult(503, {}).detail, /could not be reached/);
  assert.equal(googleClientCheckResult(400, { error: "redirect_uri_mismatch" }).ok, false);
});
