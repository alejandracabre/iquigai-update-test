"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveGeneralSettings } from "@/app/actions/general";
import { errorText } from "@/lib/error-text";

export function GeneralSettingsForm({
  crmName,
  ownerName,
  ownerSiteUrl,
}: {
  crmName: string;
  ownerName: string;
  ownerSiteUrl: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(crmName);
  const [owner, setOwner] = useState(ownerName);
  const [site, setSite] = useState(ownerSiteUrl);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    setStatus(null);
    try {
      await saveGeneralSettings({ crmName: name, ownerName: owner, ownerSiteUrl: site });
      setStatus("Saved.");
      router.refresh();
    } catch (caught) {
      setStatus(errorText(caught, "Couldn't save these settings."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <label className="flex flex-col gap-1 text-sm">
        CRM name
        <input
          value={name}
          aria-label="CRM name"
          maxLength={60}
          className="rounded-lg border border-line bg-card px-3 py-2"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Your name
        <input
          value={owner}
          aria-label="Your name"
          maxLength={60}
          className="rounded-lg border border-line bg-card px-3 py-2"
          onChange={(event) => setOwner(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Website
        <input
          value={site}
          aria-label="Website"
          maxLength={200}
          placeholder="https://"
          className="rounded-lg border border-line bg-card px-3 py-2"
          onChange={(event) => setSite(event.target.value)}
        />
      </label>
      <p className="text-sm text-ink-muted">Leave the website blank to hide the link under the title.</p>
      <button
        type="button"
        disabled={pending}
        className="w-fit cursor-pointer rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
        onClick={() => void save()}
      >
        Save
      </button>
      {status ? <p className="text-sm text-ink-muted">{status}</p> : null}
    </div>
  );
}
