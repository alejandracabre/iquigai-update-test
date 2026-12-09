import { addDays, format, startOfWeek } from "date-fns";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { TIMEZONE } from "@/lib/constants";

export function timelineMonths(start: Date, end: Date, timeZone = TIMEZONE): { label: string; time: number }[] {
  const startKey = formatInTimeZone(start, timeZone, "yyyy-MM");
  const endKey = formatInTimeZone(end, timeZone, "yyyy-MM");
  let year = Number(startKey.slice(0, 4));
  let month = Number(startKey.slice(5, 7));
  const endYear = Number(endKey.slice(0, 4));
  const endMonth = Number(endKey.slice(5, 7));
  const months: { label: string; time: number }[] = [];
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const key = `${year}-${String(month).padStart(2, "0")}-01`;
    const time = new Date(`${key}T17:00:00.000Z`).getTime();
    months.push({ label: formatInTimeZone(new Date(time), timeZone, "MMM"), time });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

export function timelineWeeks(start: Date, end: Date, timeZone = TIMEZONE): number[] {
  let cursor = startOfWeek(toZonedTime(start, timeZone), { weekStartsOn: 1 });
  const times: number[] = [];
  while (cursor.getTime() <= end.getTime() + 24 * 60 * 60 * 1000) {
    const day = format(cursor, "yyyy-MM-dd");
    const time = fromZonedTime(`${day}T00:00:00`, timeZone).getTime();
    if (time >= start.getTime() - 24 * 60 * 60 * 1000 && time <= end.getTime()) times.push(time);
    cursor = addDays(cursor, 7);
    if (times.length > 80) break;
  }
  return times;
}

export function timelineBounds(starts: string[], today: string): { start: number; end: number } {
  const times = starts.map((value) => new Date(value).getTime()).filter((value) => !Number.isNaN(value));
  const todayTime = new Date(today).getTime();
  const start = times.length ? Math.min(...times) : todayTime - 14 * 24 * 60 * 60 * 1000;
  const end = todayTime + 7 * 24 * 60 * 60 * 1000;
  return { start, end: Math.max(end, start + 24 * 60 * 60 * 1000) };
}
