import type { McpChangeNotice } from "@/lib/mcp-changes";

// Where board toasts go.
// - No card open: bottom center, above the phone bottom bar (as before).
// - Card open on desktop: a tray in the bottom left corner, in a strip the
//   card window never covers.
// - Card open on a phone: the card fills the screen and hides the bottom bar,
//   so the tray sits in a strip the card leaves free at the bottom.
export type ToastSpot = "board" | "corner" | "phone-strip";

// Height in px of the strip kept free under an open card for the tray.
export const TRAY_HEIGHT = 64;

export function toastSpot(drawerOpen: boolean, phone: boolean): ToastSpot {
  if (!drawerOpen) return "board";
  return phone ? "phone-strip" : "corner";
}

export function toastSpotClass(spot: ToastSpot): string {
  if (spot === "corner") return "fixed bottom-3 left-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-row flex-wrap-reverse items-end gap-2";
  if (spot === "phone-strip") return "fixed inset-x-3 bottom-3 z-[60] flex flex-col items-center gap-2 pb-[env(safe-area-inset-bottom)]";
  return "fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2 md:bottom-4";
}

// Space the open card leaves at the bottom of the screen. Desktop always keeps
// the strip so the window does not jump. A phone only gives it up while a
// toast is showing.
export function drawerBottomReserve(phone: boolean, toastShowing: boolean): number {
  if (!phone) return TRAY_HEIGHT;
  return toastShowing ? TRAY_HEIGHT : 0;
}

export function cardsUpdatedLabel(count: number): string {
  return `${count} ${count === 1 ? "card" : "cards"} updated`;
}

// Splits a background change notice into the open card (refresh it in place)
// and the other cards (one grouped toast).
export function splitNotice(
  notice: McpChangeNotice | null,
  openId: string | null,
): { others: McpChangeNotice | null; openChanged: boolean } {
  if (!notice) return { others: null, openChanged: false };
  const openChanged = Boolean(openId && notice.ids.includes(openId));
  const ids = openId ? notice.ids.filter((id) => id !== openId) : notice.ids;
  if (!ids.length) return { others: null, openChanged };
  return { others: { ...notice, ids, count: ids.length }, openChanged };
}

// Repeats fold into one toast: the ids are joined and counted once.
export function mergeNotice(current: McpChangeNotice | null, next: McpChangeNotice): McpChangeNotice {
  if (!current) return next;
  const ids = [...new Set([...current.ids, ...next.ids])];
  const changedAt = [current.changedAt, next.changedAt].filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
  return { changedAt, count: ids.length, ids, name: next.name ?? current.name };
}

export type BoardToast = { message: string; repeats: number };

// The same message again bumps a counter instead of stacking a second toast.
export function pushToast(list: BoardToast[], message: string): BoardToast[] {
  const found = list.find((item) => item.message === message);
  if (found) return list.map((item) => (item === found ? { ...item, repeats: item.repeats + 1 } : item));
  return [...list, { message, repeats: 1 }];
}

export function toastText(toast: BoardToast): string {
  return toast.repeats > 1 ? `${toast.message} (${toast.repeats})` : toast.message;
}

// The card window fills the screen below 640px (see RecordDrawer).
export function subscribeDrawerPhone(callback: () => void) {
  const query = window.matchMedia("(max-width: 639px)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

export function drawerPhoneNow() {
  return window.matchMedia("(max-width: 639px)").matches;
}
