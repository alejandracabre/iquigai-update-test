"use client";

import { createContext, useContext, type ReactNode } from "react";
import { crmBrand, type PublicCrmConfig } from "@/lib/config";
import type { Pipeline } from "@/lib/constants";

const PipelineContext = createContext<PublicCrmConfig | null>(null);

export function PipelineProvider({ value, children }: { value: PublicCrmConfig; children: ReactNode }) {
  return <PipelineContext.Provider value={value}>{children}</PipelineContext.Provider>;
}

export function usePipelineView(): PublicCrmConfig {
  return useContext(PipelineContext) ?? crmBrand();
}

export function usePipelineLabels(): Record<Pipeline, string> {
  const view = usePipelineView();
  return { job: view.jobLabel, fractional: view.fractionalLabel };
}

export function useSecondPipeline(): boolean {
  return usePipelineView().secondPipeline;
}
