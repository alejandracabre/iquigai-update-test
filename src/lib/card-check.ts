// Runs the open card's change check every intervalMs while the tab is visible.
// A hidden tab pauses the check. Coming back (visible again, or focus) checks
// once right away and restarts the timer. Two return events close together
// (visibilitychange and focus usually fire both) only check once.
export type CardCheckEnv = {
  isVisible: () => boolean;
  now: () => number;
  setInterval: (run: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
  on: (event: "visibilitychange" | "focus", run: () => void) => () => void;
};

export const CARD_CHECK_MS = 20000;
const RETURN_GAP_MS = 1000;

export function startCardCheck(look: () => void, env: CardCheckEnv, intervalMs = CARD_CHECK_MS): () => void {
  let timer: number | null = null;
  let last = -Infinity;

  function check() {
    last = env.now();
    look();
  }
  function startTimer() {
    if (timer === null) timer = env.setInterval(check, intervalMs);
  }
  function stopTimer() {
    if (timer !== null) env.clearInterval(timer);
    timer = null;
  }
  function onReturn() {
    if (!env.isVisible()) {
      stopTimer();
      return;
    }
    if (env.now() - last >= RETURN_GAP_MS) check();
    startTimer();
  }

  if (env.isVisible()) {
    check();
    startTimer();
  }
  const offVisible = env.on("visibilitychange", onReturn);
  const offFocus = env.on("focus", onReturn);
  return () => {
    stopTimer();
    offVisible();
    offFocus();
  };
}

export function browserCardCheckEnv(): CardCheckEnv {
  return {
    isVisible: () => document.visibilityState === "visible",
    now: () => Date.now(),
    setInterval: (run, ms) => window.setInterval(run, ms),
    clearInterval: (id) => window.clearInterval(id),
    on: (event, run) => {
      const target = event === "focus" ? window : document;
      target.addEventListener(event, run);
      return () => target.removeEventListener(event, run);
    },
  };
}
