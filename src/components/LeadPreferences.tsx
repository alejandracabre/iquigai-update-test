"use client";

import { useState } from "react";
import { acceptLeadRule, dismissLeadRule, saveLeadRules } from "@/app/actions/lead-rules";
import type { LeadRules, RuleSuggestion } from "@/lib/lead-rules";

export function LeadPreferences({
  rules,
  suggestions,
  likes,
}: {
  rules: LeadRules;
  suggestions: RuleSuggestion[];
  likes: string[];
}) {
  const [pending, setPending] = useState(false);

  async function save(form: FormData) {
    setPending(true);
    try {
      await saveLeadRules({
        roleTitles: String(form.get("roleTitles") ?? ""),
        places: String(form.get("places") ?? ""),
        locationRule: form.get("locationRule") === "on",
        provinceRule: form.get("provinceRule") === "on",
        hireProvince: String(form.get("hireProvince") ?? ""),
        employeesMin: String(form.get("employeesMin") ?? ""),
        employeesMax: String(form.get("employeesMax") ?? ""),
        skipTerms: String(form.get("skipTerms") ?? ""),
        excludedIndustries: String(form.get("excludedIndustries") ?? ""),
        minimumComp: String(form.get("minimumComp") ?? ""),
        autoDisqualify: form.get("autoDisqualify") === "on",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      <form action={save} className="flex flex-col gap-2">
        <h3 className="font-semibold">Rules I set</h3>
        <label className="flex flex-col gap-1">
          Role must contain
          <input name="roleTitles" defaultValue={rules.roleTitles.join(", ")} className="rounded-lg border border-line bg-card px-3 py-2" />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="locationRule" defaultChecked={rules.locationRule} />
          Remote in Canada or worldwide, US remote that hires in Canada, or one of these places
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="provinceRule" defaultChecked={rules.provinceRule} />
          Must hire in my province
        </label>
        <label className="flex flex-col gap-1">
          Province
          <input name="hireProvince" defaultValue={rules.hireProvince} className="rounded-lg border border-line bg-card px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1">
          Places
          <input name="places" defaultValue={rules.places.join(", ")} className="rounded-lg border border-line bg-card px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1">
          Skip
          <input name="skipTerms" defaultValue={rules.skipTerms.join(", ")} className="rounded-lg border border-line bg-card px-3 py-2" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            Employees at least
            <input name="employeesMin" defaultValue={rules.employeesMin ?? ""} inputMode="numeric" className="rounded-lg border border-line bg-card px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            Employees at most
            <input name="employeesMax" defaultValue={rules.employeesMax ?? ""} inputMode="numeric" className="rounded-lg border border-line bg-card px-3 py-2" />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          Exclude industries
          <input name="excludedIndustries" defaultValue={rules.excludedIndustries.join(", ")} className="rounded-lg border border-line bg-card px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1">
          Minimum comp
          <input name="minimumComp" defaultValue={rules.minimumComp ?? ""} inputMode="numeric" className="rounded-lg border border-line bg-card px-3 py-2" />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="autoDisqualify" defaultChecked={rules.autoDisqualify} />
          Auto-disqualify leads that break a rule
        </label>
        <button type="submit" disabled={pending} className="w-fit cursor-pointer rounded-lg bg-accent px-3 py-2 font-semibold text-on-accent disabled:opacity-60">
          {pending ? "Saving..." : "Save rules"}
        </button>
      </form>
      <div>
        <h3 className="font-semibold">Suggested rules</h3>
        {suggestions.length === 0 ? <p className="mt-1 text-ink-muted">None yet. A suggestion appears after the same reason shows up 5 times in 60 days.</p> : null}
        <ul className="mt-1 flex flex-col gap-2">
          {suggestions.map((suggestion) => (
            <li key={suggestion.key} className="flex flex-col items-start gap-1">
              <p>{suggestion.text}</p>
              <span className="flex gap-2">
                <button type="button" className="cursor-pointer font-semibold text-accent" onClick={() => void acceptLeadRule(suggestion.key)}>Accept</button>
                <button type="button" className="cursor-pointer text-ink-muted" onClick={() => void dismissLeadRule(suggestion.key)}>Dismiss</button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="font-semibold">What I like</h3>
        {likes.length === 0 ? <p className="mt-1 text-ink-muted">No pattern yet. Good and bad examples will show up here.</p> : null}
        <ul className="mt-1 flex flex-col gap-1">
          {likes.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </div>
    </div>
  );
}
