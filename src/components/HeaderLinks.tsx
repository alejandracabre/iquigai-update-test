import Link from "next/link";

export function HeaderLinks({ connected }: { connected: boolean }) {
  return (
    <>
      <Link
        href="/settings#google"
        className={`hidden shrink-0 cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium md:inline-flex ${
          connected ? "bg-accent text-on-accent" : "bg-line text-ink-muted"
        }`}
      >
        {connected ? "Google connected" : "Connect Google"}
      </Link>
      <Link href="/settings" className="text-sm text-ink-muted hover:text-accent">
        Settings
      </Link>
    </>
  );
}
