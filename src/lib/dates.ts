import { differenceInCalendarDays } from "date-fns";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { TIMEZONE } from "@/lib/constants";

export function formatDisplayDate(date: Date): string {
  return formatInTimeZone(date, TIMEZONE, "MMM d");
}

export function torontoTodayInput(now = new Date()): string {
  return formatInTimeZone(now, TIMEZONE, "yyyy-MM-dd");
}

export function torontoNoon(dateInput: string): Date {
  return fromZonedTime(`${dateInput}T12:00:00`, TIMEZONE);
}

export function isOnOrBeforeToday(iso: string, now = new Date()): boolean {
  return isOnOrBeforeTodayDate(new Date(iso), now);
}

export function isOnOrBeforeTodayDate(date: Date, now = new Date()): boolean {
  const day = formatInTimeZone(date, TIMEZONE, "yyyy-MM-dd");
  const today = formatInTimeZone(now, TIMEZONE, "yyyy-MM-dd");
  return day <= today;
}

export function dayKey(date: Date): string {
  return formatInTimeZone(date, TIMEZONE, "yyyy-MM-dd");
}

export function addTorontoDays(date: Date, days: number): Date {
  const [year, month, day] = dayKey(date).split("-").map(Number);
  const shifted = new Date(Date.UTC(year, (month ?? 1) - 1, (day ?? 1) + days));
  return torontoNoon(shifted.toISOString().slice(0, 10));
}

export function bumpLastTouch(
  current: Date | null | undefined,
  candidate: Date | null | undefined,
  now = new Date(),
): Date | null {
  if (!candidate || !isOnOrBeforeTodayDate(candidate, now)) return current ?? null;
  if (!current || candidate.getTime() > current.getTime()) return candidate;
  return current;
}

export function daysSince(iso: string, now = new Date()): number {
  return differenceInCalendarDays(toZonedTime(now, TIMEZONE), toZonedTime(new Date(iso), TIMEZONE));
}
