// Calendar writes stay on my own calendar. No guests, and Google does not email anyone.
export function calendarEvent<T extends Record<string, unknown>>(body: T) {
  const requestBody: Record<string, unknown> = { ...body };
  delete requestBody.attendees;
  return { requestBody, sendUpdates: "none" as const };
}
