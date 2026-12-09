import Link from "next/link";
import { MissingPiece } from "@/components/MissingPiece";
import { ThemeToggle } from "@/components/ThemeToggle";
import { connection } from "next/server";
import { loadGeneralSettings } from "@/lib/general-settings";

export default async function NotFound() {
  await connection();
  const brand = await loadGeneralSettings();

  return (
    <main className="relative flex flex-1 flex-col items-center justify-center px-4 py-10">
      <div className="absolute right-4 top-4" style={{ position: "absolute", top: 16, right: 16 }}>
        <ThemeToggle />
      </div>
      <p className="text-sm font-semibold text-accent">{brand.name}</p>
      <h1 className="mt-3 max-w-md text-center text-[22px] font-bold text-ink">Let&apos;s find the missing piece</h1>
      <p className="mt-2 max-w-md text-center text-sm text-ink-muted">
        This page isn&apos;t here. Maybe it moved, maybe it never existed. Your cards are all safe.
      </p>
      <MissingPiece />
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href="/" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover">
          Back to the board
        </Link>
        <Link href="/?search=1" className="rounded-lg border border-line bg-card px-4 py-2 text-sm font-semibold text-ink hover:bg-divider">
          Search cards
        </Link>
      </div>
    </main>
  );
}
