// Summary for the collapsed journey bar: "Step X of Y · current step".
export type ProgressStep = { name: string; status: string; current: boolean };

export function journeyProgress(steps: ProgressStep[]): { step: number; total: number; label: string; ratio: number } {
  const total = steps.length;
  if (!total) return { step: 0, total: 0, label: "", ratio: 0 };
  const done = steps.filter((step) => step.status === "done" || step.status === "skipped").length;
  const index = steps.findIndex((step) => step.current);
  if (index >= 0) return { step: index + 1, total, label: steps[index]?.name ?? "", ratio: done / total };
  const last = [...steps].reverse().find((step) => step.status === "done");
  return { step: done, total, label: last?.name ?? steps[0]?.name ?? "", ratio: done / total };
}

export const JOURNEY_OPEN_KEY = "ale-crm-journey-open";

// Remembered per browser. Default is collapsed.
export function readJourneyOpen(): boolean {
  try {
    return window.localStorage.getItem(JOURNEY_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeJourneyOpen(open: boolean): void {
  try {
    window.localStorage.setItem(JOURNEY_OPEN_KEY, open ? "1" : "0");
  } catch {
    // Storage can be off in private windows. The bar still works.
  }
}
