import assert from "node:assert/strict";
import test from "node:test";
import { PREVIEW_READ_ONLY } from "./database-host";
import { isHiddenServerError, visibleErrorText } from "./error-text";
import { threadForDraft, type LoadedThread } from "./gmail-api";

function serverError(message: string, digest?: string): Error {
  const error = new Error(message) as Error & { digest?: string };
  if (digest) error.digest = digest;
  return error;
}

test("a hidden production server error never shows as a raw React error", () => {
  const hidden = serverError(
    "Minified React error #441; visit https://react.dev/errors/441 for the full message or use the non-minified dev environment for full errors and additional helpful warnings.",
    "2716380457",
  );
  assert.equal(visibleErrorText(hidden, "Couldn't log that touch.", false), "Couldn't log that touch. Error ref 2716380457.");
  assert.equal(visibleErrorText(serverError("Minified React error #441"), "Couldn't write that draft.", false), "Couldn't write that draft.");
  assert.equal(
    visibleErrorText(serverError("An error occurred in the Server Components render. The specific message is omitted in production builds."), "Couldn't save.", false),
    "Couldn't save.",
  );
  assert.equal(isHiddenServerError("Add a line about what happened"), false);
});

test("a plain error keeps its message, and a read-only preview says why", () => {
  assert.equal(visibleErrorText(new Error("Add a line about what happened"), "Couldn't log that touch.", false), "Add a line about what happened");
  assert.equal(visibleErrorText("not an error", "Couldn't log that touch.", false), "Couldn't log that touch.");
  assert.equal(visibleErrorText(serverError("Minified React error #441"), "Couldn't log that touch.", true), PREVIEW_READ_ONLY);
});

const thread: LoadedThread = {
  id: "t1",
  fromEmail: "founder@brightloop.example",
  fromName: "Founder",
  subject: "Intro",
  date: "2026-12-08",
  snippet: "Thanks for reaching out",
  quote: "",
  body: "Thanks for reaching out. Happy to talk.",
  replyTo: "founder@brightloop.example",
  messageId: "<m1@mail>",
  own: false,
};

test("Draft reply answers the stored thread", async () => {
  const out = await threadForDraft("token", "t1", { address: async () => "me@example.com", load: async () => thread });
  assert.deepEqual(out, { excerpt: thread.body, to: thread.replyTo, subject: "Re: Intro", inReplyTo: "<m1@mail>" });
});

test("a thread Gmail cannot read gives a new note instead of an error", async () => {
  const original = console.error;
  console.error = () => {};
  try {
    const missing = await threadForDraft("token", "gone", {
      address: async () => "me@example.com",
      load: async () => {
        throw new Error("Gmail request failed");
      },
    });
    assert.equal(missing, null);
    const noProfile = await threadForDraft("token", "t1", {
      address: async () => {
        throw new Error("Gmail request failed");
      },
      load: async () => thread,
    });
    assert.equal(noProfile, null);
  } finally {
    console.error = original;
  }
});
