import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  checkChromeConnection,
  disconnectChrome as disconnectChromeClient,
  getChromeStatus,
  openChrome as openChromeClient,
} from "@/services/chrome-client";
import type { ActivityEntry, AppSettings, CustomerRecord, CustomerStatus } from "@/types/customer";
import type { AutomationResult } from "@/types/automation";
import type { ChromeLaunchOptions, ChromeStatus } from "@/types/chrome";

const STORAGE_KEY = "auto-appsheet:workspace:v1";

export const DEFAULT_SETTINGS: AppSettings = {
  targetUrl: "",
  websiteWaitSeconds: 30,
  dropdownWaitSeconds: 15,
  saveWaitSeconds: 30,
  retryCount: 1,
  autoCheckpoint: true,
  autoExport: false,
};

type WorkspaceState = {
  fileName: string;
  lastImportAt: string;
  records: CustomerRecord[];
  activity: ActivityEntry[];
  settings: AppSettings;
};

type WorkspaceContextValue = WorkspaceState & {
  hydrated: boolean;
  chromeStatus: ChromeStatus;
  chromeBusy: boolean;
  chromeStatusError: string;
  chromeActionError: string;
  chromeActionMessage: string;
  importRecords: (fileName: string, records: CustomerRecord[]) => void;
  addActivity: (detail: string, status?: CustomerStatus) => void;
  syncAutomationResults: (results: AutomationResult[]) => void;
  updateSettings: (settings: Partial<AppSettings>) => void;
  clearWorkspace: () => void;
  refreshChromeStatus: () => Promise<void>;
  openChrome: (options: ChromeLaunchOptions) => Promise<void>;
  checkChrome: () => Promise<void>;
  disconnectChrome: () => Promise<void>;
};

const EMPTY_WORKSPACE: WorkspaceState = {
  fileName: "",
  lastImportAt: "",
  records: [],
  activity: [],
  settings: DEFAULT_SETTINGS,
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const DISCONNECTED_CHROME: ChromeStatus = {
  available: false,
  connected: false,
  manualChromeRunning: false,
  profileInUse: false,
  targetLoaded: false,
  targetConfigured: false,
  appSurfaceDetected: false,
  customerFormOpen: false,
  automationReady: false,
  currentPageUrl: "",
  currentPageTitle: "",
  pageDiagnosticError: "",
  controlledPageCount: 0,
  appSheetAuthState: "not-configured",
};

function restoredState(value: unknown): WorkspaceState | null {
  if (!value || typeof value !== "object") return null;
  const saved = value as Partial<WorkspaceState>;
  if (!Array.isArray(saved.records) || !Array.isArray(saved.activity)) return null;
  return {
    fileName: typeof saved.fileName === "string" ? saved.fileName : "",
    lastImportAt: typeof saved.lastImportAt === "string" ? saved.lastImportAt : "",
    records: saved.records as CustomerRecord[],
    activity: saved.activity as ActivityEntry[],
    settings: { ...DEFAULT_SETTINGS, ...(saved.settings ?? {}) },
  };
}

function entryId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}`;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspace] = useState<WorkspaceState>(EMPTY_WORKSPACE);
  const [hydrated, setHydrated] = useState(false);
  const [chromeStatus, setChromeStatus] = useState<ChromeStatus>(DISCONNECTED_CHROME);
  const [chromeBusy, setChromeBusy] = useState(false);
  const [chromeStatusError, setChromeStatusError] = useState("");
  const [chromeActionError, setChromeActionError] = useState("");
  const [chromeActionMessage, setChromeActionMessage] = useState("");

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const restored = restoredState(JSON.parse(stored) as unknown);
        if (restored) setWorkspace(restored);
      }
    } catch {
      // Storage can be unavailable; the workspace remains usable in memory.
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    } catch {
      // Keep the current workspace usable when browser storage is full or unavailable.
    }
  }, [hydrated, workspace]);

  const refreshChromeStatus = useCallback(async () => {
    try {
      const status = await getChromeStatus();
      setChromeStatus(status);
      setChromeStatusError("");
    } catch (error) {
      setChromeStatus(DISCONNECTED_CHROME);
      setChromeStatusError(
        error instanceof Error ? error.message : "Không thể kiểm tra dịch vụ Chrome local.",
      );
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void refreshChromeStatus();
    const timer = window.setInterval(() => void refreshChromeStatus(), 2000);
    return () => window.clearInterval(timer);
  }, [hydrated, refreshChromeStatus]);

  const runChromeAction = useCallback(
    async (action: () => Promise<{ status: ChromeStatus; message: string }>) => {
      setChromeBusy(true);
      setChromeActionError("");
      setChromeActionMessage("");
      try {
        const result = await action();
        setChromeStatus(result.status);
        setChromeActionMessage(result.message);
        setChromeStatusError("");
      } catch (error) {
        setChromeActionError(
          error instanceof Error ? error.message : "Không thể hoàn tất thao tác Chrome.",
        );
        void refreshChromeStatus();
      } finally {
        setChromeBusy(false);
      }
    },
    [refreshChromeStatus],
  );

  const openChrome = useCallback(
    (options: ChromeLaunchOptions) => runChromeAction(() => openChromeClient(options)),
    [runChromeAction],
  );
  const checkChrome = useCallback(
    () => runChromeAction(() => checkChromeConnection()),
    [runChromeAction],
  );
  const disconnectChrome = useCallback(
    () => runChromeAction(() => disconnectChromeClient()),
    [runChromeAction],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      ...workspace,
      hydrated,
      chromeStatus,
      chromeBusy,
      chromeStatusError,
      chromeActionError,
      chromeActionMessage,
      importRecords: (fileName, records) => {
        const now = new Date().toISOString();
        const importedActivity = records
          .slice()
          .reverse()
          .map((record): ActivityEntry => ({
            id: entryId(),
            timestamp: now,
            customerName: record.name || `Dòng ${record.sourceRow}`,
            phone: record.phone || "—",
            status: record.status,
            detail:
              record.status === "PENDING"
                ? "Đã đọc từ tệp Excel; đang chờ nhập lên AppSheet."
                : record.error,
          }));
        setWorkspace((current) => ({
          ...current,
          fileName,
          lastImportAt: now,
          records,
          activity: [...importedActivity, ...current.activity].slice(0, 1000),
        }));
      },
      addActivity: (detail, status = "PENDING") => {
        const entry: ActivityEntry = {
          id: entryId(),
          timestamp: new Date().toISOString(),
          customerName: workspace.fileName || "Phiên làm việc",
          phone: "—",
          status,
          detail,
        };
        setWorkspace((current) => ({
          ...current,
          activity: [entry, ...current.activity].slice(0, 1000),
        }));
      },
      syncAutomationResults: (results) => {
        if (results.length === 0) return;
        setWorkspace((current) => {
          let nextActivity = current.activity;
          let changed = false;
          const knownRecords = new Map(current.records.map((record) => [record.id, record]));
          const updatedRecords = current.records.slice();
          for (const result of results) {
            const record = knownRecords.get(result.recordId);
            if (!record || (record.status === result.status && record.error === result.error)) {
              continue;
            }
            changed = true;
            const updated = { ...record, status: result.status, error: result.error };
            const recordIndex = updatedRecords.findIndex(
              (candidate) => candidate.id === updated.id,
            );
            if (recordIndex >= 0) updatedRecords[recordIndex] = updated;
            else updatedRecords.push(updated);
            knownRecords.set(updated.id, updated);
            const entry: ActivityEntry = {
              id: entryId(),
              timestamp: new Date().toISOString(),
              customerName: updated.name || `Dòng ${updated.sourceRow}`,
              phone: updated.phone || "—",
              status: result.status,
              detail: result.error || `Automation ghi nhận trạng thái ${result.status}.`,
            };
            nextActivity = [entry, ...nextActivity].slice(0, 1000);
          }
          return changed
            ? { ...current, records: updatedRecords, activity: nextActivity }
            : current;
        });
      },
      updateSettings: (settings) => {
        setWorkspace((current) => ({
          ...current,
          settings: { ...current.settings, ...settings },
        }));
      },
      clearWorkspace: () => setWorkspace({ ...EMPTY_WORKSPACE, settings: workspace.settings }),
      refreshChromeStatus,
      openChrome,
      checkChrome,
      disconnectChrome,
    }),
    [
      workspace,
      hydrated,
      chromeStatus,
      chromeBusy,
      chromeStatusError,
      chromeActionError,
      chromeActionMessage,
      refreshChromeStatus,
      openChrome,
      checkChrome,
      disconnectChrome,
    ],
  );

  if (!hydrated) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-background px-4 text-sm text-muted-foreground"
        role="status"
      >
        Đang khôi phục dữ liệu phiên làm việc…
      </div>
    );
  }

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside AppProvider");
  return value;
}
