import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DRAWER_ERROR_TEXT, DrawerErrorBoundary } from "./DrawerErrorBoundary";

test("a card window that fails to draw shows a plain message with Reload and Close", () => {
  assert.equal(DRAWER_ERROR_TEXT, "Something went wrong. Saved changes are safe. Unsaved edits in this card may be lost.");
  assert.deepEqual(DrawerErrorBoundary.getDerivedStateFromError(), { failed: true });
  const boundary = new DrawerErrorBoundary({ children: createElement("p", null, "card"), onClose: () => {} });
  assert.equal(renderToStaticMarkup(createElement("div", null, boundary.render())), "<div><p>card</p></div>");
  boundary.state = { failed: true };
  const html = renderToStaticMarkup(createElement("div", null, boundary.render()));
  assert.match(html, /Something went wrong\. Saved changes are safe\. Unsaved edits in this card may be lost\./);
  assert.match(html, />Reload</);
  assert.match(html, />Close</);
  assert.doesNotMatch(html, /Minified React error/);
});
