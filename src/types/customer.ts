export const CUSTOMER_STATUSES = [
  "PENDING",
  "PROCESSING",
  "SUCCESS",
  "DUPLICATE",
  "FAILED",
  "SKIPPED",
  "UNKNOWN",
] as const;

export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export type CustomerRecord = {
  id: string;
  sourceRow: number;
  phone: string;
  customerCode: string;
  name: string;
  vehicleType: string;
  color: string;
  customerStatus: string;
  source: string;
  district: string;
  status: CustomerStatus;
  error: string;
  importedAt: string;
  original: Record<string, string>;
};

export type ActivityEntry = {
  id: string;
  timestamp: string;
  customerName: string;
  phone: string;
  status: CustomerStatus;
  detail: string;
};

export type AppSettings = {
  targetUrl: string;
  websiteWaitSeconds: number;
  dropdownWaitSeconds: number;
  saveWaitSeconds: number;
  retryCount: number;
  autoCheckpoint: boolean;
  autoExport: boolean;
};
