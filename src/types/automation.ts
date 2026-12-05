import type { CustomerStatus } from "./customer";

export type AutomationPhase =
  "idle" | "running" | "paused" | "stopping" | "completed" | "stopped" | "failed";

export type AutomationResult = {
  recordId: string;
  status: CustomerStatus;
  error: string;
};

export type AutomationSnapshot = {
  phase: AutomationPhase;
  total: number;
  processed: number;
  currentRecordId: string;
  message: string;
  results: AutomationResult[];
};
