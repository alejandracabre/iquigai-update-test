"use client";

import { useState } from "react";
import { crmBrand } from "@/lib/config";
import { saveNotificationSettings, savePushSubscription } from "@/app/actions/follow-ups";

export function NotificationSettings({
  morningDigest,
  interviewAlerts,
  followUpCalendar,
  publicKey,
}: {
  morningDigest: boolean;
  interviewAlerts: boolean;
  followUpCalendar: boolean;
  publicKey: string | null;
}) {
  const [morning, setMorning] = useState(morningDigest);
  const [interviews, setInterviews] = useState(interviewAlerts);
  const [calendar, setCalendar] = useState(followUpCalendar);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function toggle(nextMorning: boolean, nextInterviews: boolean, nextCalendar: boolean) {
    setMorning(nextMorning);
    setInterviews(nextInterviews);
    setCalendar(nextCalendar);
    setStatus(null);
    try {
      await saveNotificationSettings({ morningDigest: nextMorning, interviewAlerts: nextInterviews, followUpCalendar: nextCalendar });
    } catch (caught) {
      setStatus(caught instanceof Error ? caught.message : "Couldn't save those settings.");
    }
  }

  async function enable() {
    setStatus(null);
    if (!publicKey) {
      setStatus("Add the VAPID keys to turn on notifications.");
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("This browser cannot show notifications yet.");
      return;
    }
    setPending(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("Notifications are blocked in this browser.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytes(publicKey) as BufferSource,
      });
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error("This browser did not return a subscription.");
      await savePushSubscription({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } });
      setStatus("This phone will get the morning count.");
    } catch (caught) {
      setStatus(caught instanceof Error ? caught.message : "Couldn't turn on notifications.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <NoticeRow
        name="Morning count"
        summary="One push at 8:30am Toronto with how many things are due."
        checked={morning}
        onChange={(value) => void toggle(value, interviews, calendar)}
      />
      <NoticeRow
        name="New interview or reply"
        summary="A push when a new interview or reply is detected."
        checked={interviews}
        onChange={(value) => void toggle(morning, value, calendar)}
      />
      <NoticeRow
        name="Follow-ups on my calendar"
        summary={`All-day events on a calendar named ${crmBrand().calendarName}. Nothing is invited.`}
        checked={calendar}
        onChange={(value) => void toggle(morning, interviews, value)}
      />
      <div className="flex h-10 items-center gap-2 px-3" style={{ height: 40 }}>
        <button
          type="button"
          disabled={pending}
          className="inline-flex h-7 cursor-pointer items-center rounded-md bg-accent px-2 text-[13px] font-semibold text-on-accent disabled:opacity-60"
          style={{ height: 28 }}
          onClick={() => void enable()}
        >
          {pending ? "Turning on" : "Turn on this phone"}
        </button>
        {status ? <span className="min-w-0 truncate text-[13px] text-ink-muted">{status}</span> : null}
      </div>
    </div>
  );
}

function NoticeRow({
  name,
  summary,
  checked,
  onChange,
}: {
  name: string;
  summary: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex h-10 cursor-pointer items-center gap-2 border-b border-line px-3" style={{ height: 40 }}>
      <span className="shrink-0 text-sm font-medium">{name}</span>
      <span className="min-w-0 flex-1 truncate text-[13px] text-ink-muted" title={summary}>
        {summary}
      </span>
      <input type="checkbox" className="size-4 shrink-0" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function bytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}
