export type AppSheetAuthState =
  "not-configured" | "target-not-loaded" | "login-required" | "authenticated" | "unknown";

export type ChromeStatus = {
  available: boolean;
  connected: boolean;
  manualChromeRunning: boolean;
  profileInUse: boolean;
  targetLoaded: boolean;
  targetConfigured: boolean;
  appSurfaceDetected: boolean;
  customerFormOpen: boolean;
  automationReady: boolean;
  currentPageUrl: string;
  currentPageTitle: string;
  pageDiagnosticError: string;
  controlledPageCount: number;
  appSheetAuthState: AppSheetAuthState;
};

export type ChromeActionResult = {
  status: ChromeStatus;
  message: string;
};

export type ChromePageInspection = {
  url: string;
  title: string;
  readyState: string;
  invalidFields: string[];
  saveSignals: {
    success: boolean;
    duplicate: boolean;
    failure: boolean;
  };
  headings: string[];
  forms: Array<{
    label: string;
    fields: Array<{
      tag: string;
      type: string;
      id: string;
      name: string;
      role: string;
      label: string;
      placeholder: string;
      required: boolean;
    }>;
  }>;
  controls: Array<{
    tag: string;
    type: string;
    id: string;
    name: string;
    role: string;
    label: string;
    placeholder: string;
    required: boolean;
  }>;
  actions: Array<{
    tag: string;
    role: string;
    label: string;
  }>;
  tables: Array<{
    headers: string[];
    rowCount: number;
  }>;
  frames: Array<{
    name: string;
    url: string;
  }>;
};

export type ChromeDropdownInspection = {
  field: string;
  options: string[];
};

export type ChromeLaunchOptions = {
  targetUrl: string;
};
