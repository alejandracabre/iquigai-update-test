// Merges a newer copy of the open card into the card window.
// baseline: the values the window last loaded or saved.
// local: what is in the fields now.
// incoming: the newer values from the server.
// A field the user did not touch takes the new value right away (so the
// header shows a new stage or pipeline at once). A field the user edited keeps
// the edit, and the window asks "This card changed. Reload?".
export type CardSync = { values: string[]; baseline: string[]; changed: boolean; askReload: boolean };

export function mergeIncoming(baseline: string[], local: string[], incoming: string[]): CardSync {
  let changed = false;
  let edited = false;
  const values = incoming.map((next, index) => {
    const base = baseline[index] ?? "";
    const mine = local[index] ?? "";
    if (mine !== base) edited = true;
    if (next === base) return mine;
    changed = true;
    return mine === base ? next : mine;
  });
  return { values, baseline: incoming, changed, askReload: changed && edited };
}
