import assert from "node:assert/strict";
import test from "node:test";
import { TRAY_HEIGHT, cardsUpdatedLabel, drawerBottomReserve, mergeNotice, pushToast, splitNotice, toastSpot, toastSpotClass, toastText } from "./toast-rules";

test("toasts go to the bottom left corner or the phone strip while a card is open", () => {
  assert.equal(toastSpot(false, false), "board");
  assert.equal(toastSpot(false, true), "board");
  assert.equal(toastSpot(true, false), "corner");
  assert.equal(toastSpot(true, true), "phone-strip");
  assert.match(toastSpotClass("corner"), /bottom-3 left-4/);
  // The tray sits above the card window layer.
  assert.match(toastSpotClass("corner"), /z-\[60\]/);
});

test("the card window always leaves the tray strip free, so toasts never cover it", () => {
  assert.equal(drawerBottomReserve(false, false), TRAY_HEIGHT);
  assert.equal(drawerBottomReserve(false, true), TRAY_HEIGHT);
  assert.equal(drawerBottomReserve(true, false), 0);
  assert.equal(drawerBottomReserve(true, true), TRAY_HEIGHT);
  // A tray toast (about 36px tall at bottom 12px) fits inside the strip.
  assert.ok(12 + 36 <= TRAY_HEIGHT);
});

test("changes to the open card are not toasted, other cards are grouped", () => {
  const notice = { changedAt: "2026-12-08T10:00:00.000Z", count: 4, ids: ["open", "a", "b", "c"], name: "Claude" };
  const split = splitNotice(notice, "open");
  assert.equal(split.openChanged, true);
  assert.deepEqual(split.others?.ids, ["a", "b", "c"]);
  assert.equal(cardsUpdatedLabel(split.others?.count ?? 0), "3 cards updated");
  assert.equal(cardsUpdatedLabel(1), "1 card updated");
  assert.deepEqual(splitNotice({ ...notice, ids: ["open"], count: 1 }, "open"), { others: null, openChanged: true });
  assert.equal(splitNotice(notice, null).others?.count, 4);
});

test("repeats fold into one toast", () => {
  const first = { changedAt: "2026-12-08T10:00:00.000Z", count: 2, ids: ["a", "b"], name: "Claude" };
  const second = { changedAt: "2026-12-08T10:01:00.000Z", count: 2, ids: ["b", "c"], name: "Claude" };
  const merged = mergeNotice(first, second);
  assert.deepEqual(merged.ids, ["a", "b", "c"]);
  assert.equal(merged.count, 3);
  assert.equal(merged.changedAt, second.changedAt);
  const list = pushToast(pushToast(pushToast([], "Moved to Applied"), "Moved to Applied"), "Couldn't move that card.");
  assert.equal(list.length, 2);
  assert.equal(toastText(list[0]!), "Moved to Applied (2)");
});
