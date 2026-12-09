// Save state for the open card. It lives in the card window, so it only ever
// describes that card.
export type SaveStatus =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved" }
  | { state: "error"; message: string };

export type SaveEvent = { type: "start" } | { type: "done" } | { type: "fail"; message: string } | { type: "clear" };

// How long "Saved" stays next to the Save button.
export const SAVED_MS = 2000;

export function nextSaveStatus(status: SaveStatus, event: SaveEvent): SaveStatus {
  switch (event.type) {
    case "start":
      return { state: "saving" };
    case "done":
      return { state: "saved" };
    case "fail":
      return { state: "error", message: event.message };
    case "clear":
      // Only "Saved" fades. An error stays until the next save.
      return status.state === "saved" ? { state: "idle" } : status;
  }
}

export function saveStatusText(status: SaveStatus): string | null {
  if (status.state === "saving") return "Saving...";
  if (status.state === "saved") return "Saved";
  if (status.state === "error") return `${errorSentence(status.message)} Your edits are still here.`;
  return null;
}

// "Failed to fetch" is what a browser says when it cannot reach the app.
function errorSentence(message: string): string {
  const text = message.trim() || "Couldn't save.";
  if (/failed to fetch|network|load failed/i.test(text)) return "Couldn't reach the CRM. Check your connection and save again.";
  const sentence = /[.!?]$/.test(text) ? text : `${text}.`;
  return /^couldn'?t|^could not/i.test(sentence) ? sentence : `Couldn't save: ${sentence}`;
}
