import assert from "node:assert/strict";
import test from "node:test";
import { CARD_CHECK_MS, startCardCheck, type CardCheckEnv } from "./card-check";

function fakeEnv() {
  let visible = true;
  let clock = 0;
  let nextId = 1;
  const timers = new Map<number, { run: () => void; ms: number; due: number }>();
  const handlers: Record<string, Set<() => void>> = { visibilitychange: new Set(), focus: new Set() };
  const env: CardCheckEnv = {
    isVisible: () => visible,
    now: () => clock,
    setInterval: (run, ms) => {
      const id = nextId++;
      timers.set(id, { run, ms, due: clock + ms });
      return id;
    },
    clearInterval: (id) => void timers.delete(id),
    on: (event, run) => {
      handlers[event]!.add(run);
      return () => handlers[event]!.delete(run);
    },
  };
  return {
    env,
    timers,
    handlers,
    advance(ms: number) {
      const end = clock + ms;
      for (;;) {
        const next = [...timers.values()].sort((a, b) => a.due - b.due)[0];
        if (!next || next.due > end) break;
        clock = next.due;
        next.due += next.ms;
        next.run();
      }
      clock = end;
    },
    hide() {
      visible = false;
      for (const run of handlers.visibilitychange!) run();
    },
    show() {
      visible = true;
      for (const run of handlers.visibilitychange!) run();
    },
    focus() {
      for (const run of handlers.focus!) run();
    },
  };
}

test("checks on open and every 20 seconds while visible", () => {
  const fake = fakeEnv();
  let looks = 0;
  startCardCheck(() => looks++, fake.env);
  assert.equal(looks, 1);
  fake.advance(CARD_CHECK_MS * 3);
  assert.equal(looks, 4);
});

test("a hidden tab pauses the check, and coming back checks once", () => {
  const fake = fakeEnv();
  let looks = 0;
  startCardCheck(() => looks++, fake.env);
  fake.hide();
  assert.equal(fake.timers.size, 0);
  fake.advance(CARD_CHECK_MS * 10);
  assert.equal(looks, 1);
  // Browsers fire visibilitychange and focus together on return: one check.
  fake.show();
  fake.focus();
  assert.equal(looks, 2);
  assert.equal(fake.timers.size, 1);
  fake.advance(CARD_CHECK_MS);
  assert.equal(looks, 3);
});

test("a window opened in a hidden tab waits until the tab is visible", () => {
  const fake = fakeEnv();
  fake.hide();
  let looks = 0;
  const stop = startCardCheck(() => looks++, fake.env);
  assert.equal(looks, 0);
  assert.equal(fake.timers.size, 0);
  fake.show();
  assert.equal(looks, 1);
  stop();
  assert.equal(fake.timers.size, 0);
  assert.equal(fake.handlers.visibilitychange!.size + fake.handlers.focus!.size, 0);
});
