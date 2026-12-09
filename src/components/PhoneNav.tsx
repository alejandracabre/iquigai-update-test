"use client";

import Link from "next/link";

type Item = "today" | "board" | "inbox" | "performance";

export function PhoneNav({
  active,
  onAdd,
  overdueCount = 0,
  inboxCount = 0,
}: {
  active: Item | null;
  onAdd?: () => void;
  overdueCount?: number;
  inboxCount?: number;
}) {
  const item = "flex cursor-pointer flex-col items-center justify-center gap-0.5 py-2 text-[11px]";
  const tone = (itemKey: Item) => (active === itemKey ? "text-accent" : "text-ink-muted");
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="Phone"
    >
      <div className="grid grid-cols-5">
        <Link
          href="/today"
          className={`${item} ${tone("today")}`}
          aria-current={active === "today" ? "page" : undefined}
          aria-label={overdueCount > 0 ? `Today, ${overdueCount} overdue` : "Today"}
        >
          <span className="relative">
            Today
            {overdueCount > 0 ? (
              <span className="absolute -right-4 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C4841D] px-1 text-[10px] font-semibold leading-none text-white">
                {overdueCount > 9 ? "9+" : overdueCount}
              </span>
            ) : null}
          </span>
        </Link>
        <Link href="/" className={`${item} ${tone("board")}`} aria-current={active === "board" ? "page" : undefined}>
          Board
        </Link>
        <Link
          href="/inbox"
          className={`${item} ${tone("inbox")}`}
          aria-current={active === "inbox" ? "page" : undefined}
          aria-label={inboxCount > 0 ? `Inbox, ${inboxCount} waiting` : "Inbox"}
        >
          <span className="relative">
            Inbox
            {inboxCount > 0 ? (
              <span className="absolute -right-4 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-none text-on-accent">
                {inboxCount > 9 ? "9+" : inboxCount}
              </span>
            ) : null}
          </span>
        </Link>
        {onAdd ? (
          <button type="button" className={`${item} text-ink-muted`} onClick={onAdd}>
            Add
          </button>
        ) : (
          <Link href="/?add=1" className={`${item} text-ink-muted`}>
            Add
          </Link>
        )}
        <Link
          href="/performance"
          className={`${item} ${tone("performance")}`}
          aria-current={active === "performance" ? "page" : undefined}
        >
          Performance
        </Link>
      </div>
    </nav>
  );
}

