"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addDemoCards, deleteDemoCards } from "@/app/actions/pipelines";
import { errorText } from "@/lib/error-text";

export function DemoCards({ count }: { count: number }) {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<string>) {
    setPending(true);
    setStatus(null);
    try {
      setStatus(await action());
      router.refresh();
    } catch (caught) {
      setStatus(errorText(caught, "Couldn't update the demo cards."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col items-start gap-2">
      <h3 className="text-sm font-semibold">Demo cards</h3>
      <p className="text-sm text-ink-muted">
        {count === 0 ? "No demo cards on the board." : `${count} demo ${count === 1 ? "card" : "cards"} on the board.`} Fictional companies only.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          className="cursor-pointer rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
          onClick={() => void run(addDemoCards)}
        >
          Add demo cards
        </button>
        <button
          type="button"
          disabled={pending || count === 0}
          className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm font-semibold disabled:opacity-60"
          onClick={() => void run(deleteDemoCards)}
        >
          Delete demo cards
        </button>
      </div>
      {status ? <p className="text-sm text-ink-muted">{status}</p> : null}
    </div>
  );
}
