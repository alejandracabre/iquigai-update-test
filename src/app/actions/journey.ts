"use server";

import type { Pipeline } from "@/lib/constants";
import type { ActivityType, CloseOutcome } from "@/lib/card-journey";
import {
  addCustomJourneyStep,
  addJourneyActivity,
  addJourneyCalendar,
  closeJourney,
  completeJourneyStep,
  focusJourneyStep,
  loadJourneyView,
  planJourneyStep,
  saveJourneyInterview,
  saveProcessSteps,
  skipJourneyStep,
  type JourneyPatch,
  type JourneyView,
} from "@/lib/journey-store";

export type { JourneyPatch, JourneyView };

export async function loadJourney(id: string): Promise<JourneyView> {
  return loadJourneyView(id);
}

export async function markJourneyDone(id: string, position: number, date: string) {
  return completeJourneyStep(id, position, date);
}

// Untick a step: it becomes the current step again and the steps after it reopen.
export async function reopenJourneyStep(id: string, position: number) {
  return focusJourneyStep(id, position, null);
}

export async function markJourneySkipped(id: string, position: number) {
  return skipJourneyStep(id, position);
}

export async function planJourney(id: string, position: number, date: string, note: string) {
  return planJourneyStep(id, position, date, note);
}

export async function logJourneyActivity(id: string, type: ActivityType, date: string, summary: string) {
  return addJourneyActivity(id, type, date, summary);
}

export async function createJourneyStep(id: string, name: string) {
  return addCustomJourneyStep(id, name);
}

export async function saveJourneyDetails(
  id: string,
  position: number,
  input: { interviewer: string; questions: string; prep: string; note: string; date: string },
) {
  return saveJourneyInterview(id, position, input);
}

export async function closeJourneyCard(id: string, position: number, outcome: CloseOutcome) {
  return closeJourney(id, position, outcome);
}

export async function calendarJourneyStep(id: string, position: number) {
  return addJourneyCalendar(id, position);
}

export async function saveProcess(pipeline: Pipeline, steps: Array<{ name: string; stage: string; label: string; interview: boolean }>) {
  await saveProcessSteps(pipeline, steps);
}
