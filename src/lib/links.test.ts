import assert from "node:assert/strict";
import test from "node:test";
import { linkParts, safeHref } from "./links";

test("an http URL can be opened, and other text cannot", () => {
  assert.equal(safeHref("https://hooli.example/jobs"), "https://hooli.example/jobs");
  assert.equal(safeHref("www.hooli.example"), "https://www.hooli.example/");
  assert.equal(safeHref("hooli"), null);
  assert.equal(safeHref("javascript:alert(1)"), null);
});

test("notes keep the surrounding text and link the URL", () => {
  const parts = linkParts("See https://hooli.example/jobs, then reply.");
  assert.equal(parts.map((part) => part.text).join(""), "See https://hooli.example/jobs, then reply.");
  assert.equal(parts.find((part) => part.href)?.href, "https://hooli.example/jobs");
  assert.equal(parts.find((part) => part.href)?.text, "https://hooli.example/jobs");
});
