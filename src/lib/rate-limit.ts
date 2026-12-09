export const LOCK_WINDOW_MS = 15 * 60 * 1000;
export const MAX_TRIES = 5;
const WINDOW_MS = LOCK_WINDOW_MS;
const failures = new Map<string, number[]>();

export function tooManyAttempts(ip: string): boolean {
  return recent(ip).length >= MAX_TRIES;
}

export function recordFailure(ip: string) {
  const stamps = recent(ip);
  stamps.push(Date.now());
  failures.set(ip, stamps);
}

function recent(ip: string): number[] {
  const now = Date.now();
  return (failures.get(ip) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
}
