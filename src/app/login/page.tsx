import { Suspense } from "react";
import { login } from "@/app/actions/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { connection } from "next/server";
import { ownerLabel } from "@/lib/config";
import { loadGeneralSettings } from "@/lib/general-settings";

const ERRORS: Record<string, string> = {
  password: "That password is not right.",
  rate: "Too many tries. Wait 15 minutes.",
  config: "Login is not configured yet.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-ink-muted">Loading...</p>}>
      <LoginForm searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginForm({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const errorKey = typeof params.error === "string" ? params.error : "";
  const next = typeof params.next === "string" ? params.next : "/";
  const error = ERRORS[errorKey];
  await connection();
  const brand = await loadGeneralSettings();

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <form action={login} className="w-full max-w-sm rounded-lg bg-card p-6 shadow-paper">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-bold text-ink sm:text-[22px]">{brand.name}</h1>
            {brand.ownerSiteUrl ? (
              <a href={brand.ownerSiteUrl} className="text-xs text-ink-muted hover:text-accent">
                {ownerLabel(brand.ownerSiteUrl)}
              </a>
            ) : null}
          </div>
          <ThemeToggle />
        </div>
        <label className="mt-6 flex flex-col gap-1 text-sm">
          Password
          <input
            name="password"
            type="password"
            required
            autoFocus
            autoComplete="current-password"
            className="rounded-lg border border-line bg-card px-3 py-2 text-ink"
          />
        </label>
        <input type="hidden" name="next" value={next} />
        {error ? <p className="mt-3 text-sm text-accent-warm">{error}</p> : null}
        <button
          type="submit"
          className="mt-4 w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover"
        >
          Log in
        </button>
      </form>
    </main>
  );
}
