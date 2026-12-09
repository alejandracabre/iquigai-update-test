import { calendarEvent } from "@/lib/calendar";
import { loadGeneralSettings } from "@/lib/general-settings";
import { followUpEvent, interviewEvent, matchCalendarEvent, type CalendarEventView } from "@/lib/calendar-events";
import { assertLocalWriteAllowed, assertPreviewWritable } from "@/lib/database-host";
import { dayKey, torontoNoon } from "@/lib/dates";
import { cardView } from "@/lib/company-store";
import { db } from "@/lib/db";
import { personEmailsByCard } from "@/lib/people-store";
import { loadDue } from "@/lib/due";
import { googleAccessToken } from "@/lib/google-auth";
import { parseAliases } from "@/lib/aliases";
import { publicPath } from "@/lib/public-url";
import { stepForRound } from "@/lib/steps";
import { plainSyncError } from "@/lib/sync-error";

async function followUpCalendarName(): Promise<string> {
  return (await loadGeneralSettings()).calendarName;
}

export async function syncInterviewRound(roundId: string): Promise<boolean> {
  const token = await googleAccessToken();
  if (!token) return false;
  const round = await db.interviewRound.findUnique({
    where: { id: roundId },
    include: { record: { include: { org: true, tasks: { select: { docUrl: true }, orderBy: { date: "desc" } } } } },
  });
  if (!round) return false;
  if (!round.date || round.status === "cancelled") {
    if (round.calendarEventId) await deleteEvent("primary", round.calendarEventId, token);
    if (round.calendarEventId) await db.interviewRound.update({ where: { id: round.id }, data: { calendarEventId: null } });
    return false;
  }
  const prep = round.record.tasks.find((task) => task.docUrl)?.docUrl ?? null;
  const step = stepForRound(round) ?? "Interview";
  const packed = calendarEvent(
    interviewEvent({
      company: round.record.org.name || round.record.name,
      step,
      role: round.record.role,
      interviewer: round.interviewer,
      cardUrl: publicPath(`/?pipeline=${round.record.pipeline}&ids=${round.record.id}`),
      prepUrl: prep,
      start: round.date,
    }),
  );
  const hadEvent = Boolean(round.calendarEventId);
  const eventId = round.calendarEventId
    ? (await updateEvent("primary", round.calendarEventId, packed, token)) || (await insertEvent("primary", packed, token))
    : await insertEvent("primary", packed, token);
  if (eventId && eventId !== round.calendarEventId) {
    await db.interviewRound.update({ where: { id: round.id }, data: { calendarEventId: eventId } });
  }
  return Boolean(eventId) && !hadEvent;
}

export async function removeRecordEvents(recordId: string): Promise<void> {
  const [rounds, follows, sync] = await Promise.all([
    db.interviewRound.findMany({ where: { recordId }, select: { calendarEventId: true } }),
    db.calendarFollowUp.findMany({ where: { recordId } }),
    db.syncState.findUnique({ where: { id: 1 }, select: { followUpCalendarId: true } }),
  ]);
  const token = await googleAccessToken();
  if (token) {
    for (const round of rounds) {
      if (round.calendarEventId) await deleteEvent("primary", round.calendarEventId, token);
    }
    if (sync?.followUpCalendarId) {
      for (const row of follows) await deleteEvent(sync.followUpCalendarId, row.eventId, token);
    }
  }
  await db.calendarFollowUp.deleteMany({ where: { recordId } });
}

export async function syncFollowUpCalendar(): Promise<number> {
  const token = await googleAccessToken();
  if (!token) return 0;
  const settings = await db.notificationSetting.findUnique({ where: { id: 1 } });
  const enabled = settings?.followUpCalendar ?? true;
  const existing = await db.calendarFollowUp.findMany();
  if (!enabled) {
    const sync = await db.syncState.findUnique({ where: { id: 1 }, select: { followUpCalendarId: true } });
    if (sync?.followUpCalendarId) {
      for (const row of existing) await deleteEvent(sync.followUpCalendarId, row.eventId, token);
    }
    await db.calendarFollowUp.deleteMany();
    return 0;
  }
  const calendarId = await ensureFollowUpCalendar(token);
  if (!calendarId) return 0;
  const due = await loadDue();
  const wanted = new Set(due.items.map((item) => followKey(item)));
  for (const row of existing) {
    if (wanted.has(followKey(row))) continue;
    await deleteEvent(calendarId, row.eventId, token);
    await db.calendarFollowUp.delete({ where: { id: row.id } });
  }
  let added = 0;
  for (const item of due.items) {
    const current = existing.find((row) => followKey(row) === followKey(item));
    const packed = calendarEvent(
      followUpEvent({
        company: item.company,
        message: item.why,
        day: dayKey(item.due),
        cardUrl: publicPath(`/?ids=${item.recordId}`),
      }),
    );
    const eventId = current
      ? (await updateEvent(calendarId, current.eventId, packed, token)) || (await insertEvent(calendarId, packed, token))
      : await insertEvent(calendarId, packed, token);
    if (!eventId) continue;
    await db.calendarFollowUp.upsert({
      where: { recordId_ruleId_basisKey: { recordId: item.recordId, ruleId: item.ruleId, basisKey: item.basisKey } },
      create: { recordId: item.recordId, ruleId: item.ruleId, basisKey: item.basisKey, eventId },
      update: { eventId },
    });
    if (!current) added += 1;
  }
  return added;
}

function storedStart(start: string | null): Date | null {
  if (!start) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return torontoNoon(start);
  const date = new Date(start);
  return Number.isNaN(date.getTime()) ? null : date;
}

function followKey(item: { recordId: string; ruleId: string; basisKey: string }): string {
  return `${item.recordId}\u0000${item.ruleId}\u0000${item.basisKey}`;
}

export async function importCalendarSuggestions(): Promise<number> {
  const token = await googleAccessToken();
  if (!token) return 0;
  const now = new Date();
  const until = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const events = await listEvents("primary", now.toISOString(), until.toISOString(), token);
  const [records, contacts, owned] = await Promise.all([
    db.record.findMany({
      select: {
        id: true,
        name: true,
        interviewRounds: { select: { date: true, status: true } },
        org: true,
      },
    }).then((rows) => rows.map(cardView)),
    personEmailsByCard(),
    db.interviewRound.findMany({ where: { calendarEventId: { not: null } }, select: { calendarEventId: true } }),
  ]);
  const ownEventIds = new Set(owned.map((round) => round.calendarEventId).filter((id): id is string => Boolean(id)));
  let created = 0;
  for (const event of events) {
    const match = matchCalendarEvent(
      event,
      records.map((record) => ({
        id: record.id,
        name: record.name,
        company: record.company,
        aliases: parseAliases(record.aliases),
        website: record.website,
        roundDays: record.interviewRounds
          .filter((round) => round.date && round.status !== "cancelled")
          .map((round) => dayKey(round.date as Date)),
      })),
      contacts,
      ownEventIds,
    );
    if (!match) continue;
    const existing = await db.suggestion.findUnique({
      where: { source_sourceThreadId_kind: { source: "calendar", sourceThreadId: event.id, kind: "add_interview_round" } },
    });
    if (existing) continue;
    await db.suggestion.create({
      data: {
        kind: "add_interview_round",
        recordId: match.recordId,
        source: "calendar",
        sourceThreadId: event.id,
        sourceSubject: event.summary,
        sourceDate: storedStart(event.start),
        payload: JSON.stringify({ recordId: match.recordId, company: match.company, summary: event.summary, start: event.start }),
      },
    });
    created += 1;
  }
  await db.syncState.upsert({
    where: { id: 1 },
    create: { id: 1, lastCalendarSyncAt: new Date() },
    update: { lastCalendarSyncAt: new Date() },
  });
  return created;
}

export async function syncCalendar(): Promise<{ eventsAdded: number; suggestions: number }> {
  assertLocalWriteAllowed();
  try {
    const rounds = await db.interviewRound.findMany({
      where: { OR: [{ date: { not: null } }, { calendarEventId: { not: null } }] },
      select: { id: true },
    });
    let eventsAdded = 0;
    for (const round of rounds) {
      if (await syncInterviewRound(round.id)) eventsAdded += 1;
    }
    eventsAdded += await syncFollowUpCalendar();
    const suggestions = await importCalendarSuggestions();
    await db.syncState.upsert({
      where: { id: 1 },
      create: { id: 1, lastCalendarAdded: eventsAdded, lastCalendarError: null, lastCalendarErrorAt: null },
      update: { lastCalendarAdded: eventsAdded, lastCalendarError: null, lastCalendarErrorAt: null },
    });
    return { eventsAdded, suggestions };
  } catch (error) {
    const message = plainSyncError(error, "calendar");
    await db.syncState.upsert({
      where: { id: 1 },
      create: { id: 1, lastCalendarError: message, lastCalendarErrorAt: new Date() },
      update: { lastCalendarError: message, lastCalendarErrorAt: new Date() },
    }).catch(() => undefined);
    throw new Error(message);
  }
}

async function ensureFollowUpCalendar(token: string): Promise<string | null> {
  const sync = await db.syncState.findUnique({ where: { id: 1 } });
  if (sync?.followUpCalendarId) return sync.followUpCalendarId;
  const listed = await calendarFetch(token, "/users/me/calendarList?maxResults=250");
  const items = Array.isArray(listed?.items) ? listed.items : [];
  const calendarName = await followUpCalendarName();
  const found = items.find((item) => item.summary === calendarName && typeof item.id === "string");
  const id = typeof found?.id === "string" ? found.id : await insertCalendar(token, calendarName);
  if (!id) return null;
  await db.syncState.upsert({
    where: { id: 1 },
    create: { id: 1, followUpCalendarId: id },
    update: { followUpCalendarId: id },
  });
  return id;
}

async function insertCalendar(token: string, calendarName: string): Promise<string | null> {
  const packed = calendarEvent({ summary: calendarName, timeZone: "America/Toronto" });
  const created = await calendarFetch(token, "/calendars", { method: "POST", body: packed.requestBody });
  return typeof created?.id === "string" ? created.id : null;
}

async function listEvents(calendarId: string, timeMin: string, timeMax: string, token: string): Promise<CalendarEventView[]> {
  const params = new URLSearchParams({ timeMin, timeMax, singleEvents: "true", orderBy: "startTime", maxResults: "250" });
  const listed = await calendarFetch(token, `/calendars/${encodeURIComponent(calendarId)}/events?${params}`);
  const items = Array.isArray(listed?.items) ? listed.items : [];
  return items.map(toView).filter((item): item is CalendarEventView => Boolean(item));
}

function toView(item: Json): CalendarEventView | null {
  if (!item || typeof item.id !== "string" || item.status === "cancelled") return null;
  const start = item.start && typeof item.start === "object" ? item.start : null;
  const when =
    start && typeof start.dateTime === "string" ? start.dateTime : start && typeof start.date === "string" ? start.date : null;
  return {
    id: item.id,
    summary: typeof item.summary === "string" ? item.summary : "",
    description: typeof item.description === "string" ? item.description : "",
    start: when,
    emails: guestEmails(item),
  };
}

function guestEmails(item: Json): string[] {
  const raw = item["attendees"];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((guest) => {
      if (!guest || typeof guest !== "object") return "";
      const email = (guest as { email?: unknown }).email;
      return typeof email === "string" ? email : "";
    })
    .filter(Boolean);
}

type Packed = ReturnType<typeof calendarEvent>;

async function insertEvent(calendarId: string, packed: Packed, token: string): Promise<string | null> {
  const params = new URLSearchParams({ sendUpdates: packed.sendUpdates });
  const created = await calendarFetch(token, `/calendars/${encodeURIComponent(calendarId)}/events?${params}`, {
    method: "POST",
    body: packed.requestBody,
  });
  return typeof created?.id === "string" ? created.id : null;
}

async function updateEvent(calendarId: string, eventId: string, packed: Packed, token: string): Promise<string | null> {
  const params = new URLSearchParams({ sendUpdates: packed.sendUpdates });
  const updated = await calendarFetch(token, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?${params}`, {
    method: "PATCH",
    body: packed.requestBody,
  });
  return typeof updated?.id === "string" ? updated.id : null;
}

export async function removeSyncedRounds(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const rounds = await db.interviewRound.findMany({ where: { id: { in: ids } }, select: { id: true, calendarEventId: true } });
  const token = await googleAccessToken();
  if (token) {
    for (const round of rounds) {
      if (round.calendarEventId) await deleteEvent("primary", round.calendarEventId, token).catch(() => undefined);
    }
  }
  await db.interviewRound.deleteMany({ where: { id: { in: ids } } });
}

async function deleteEvent(calendarId: string, eventId: string, token: string): Promise<void> {
  const packed = calendarEvent({});
  const params = new URLSearchParams({ sendUpdates: packed.sendUpdates });
  await calendarFetch(token, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?${params}`, {
    method: "DELETE",
  });
}

type Json = Record<string, unknown> & { id?: unknown; summary?: unknown; items?: unknown; start?: { dateTime?: unknown; date?: unknown }; status?: unknown };

async function calendarFetch(token: string, path: string, init?: { method?: string; body?: Record<string, unknown> }): Promise<Json | null> {
  if ((init?.method ?? "GET") !== "GET") assertPreviewWritable();
  const response = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  if (response.status === 204) return {};
  if (response.status === 401) throw new Error("Google is not connected");
  if (response.status === 403) throw new Error("Calendar access was not granted. Connect Google again.");
  if (!response.ok) return null;
  try {
    return (await response.json()) as Json;
  } catch {
    return null;
  }
}
