import { spawn, type ChildProcess } from "node:child_process";
import { access, lstat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { isIP } from "node:net";

import { chromium, errors, type BrowserContext, type Page } from "playwright-core";

import { addCustomerButton, revealAddCustomerButton } from "./appsheet-actions";

import type {
  AppSheetAuthState,
  ChromeActionResult,
  ChromeDropdownInspection,
  ChromeLaunchOptions,
  ChromePageInspection,
  ChromeStatus,
} from "../types/chrome";

type PageSignals = {
  readyState: string;
  loginFormVisible: boolean;
  appSurfaceVisible: boolean;
  createCustomerActionVisible: boolean;
  customerFormReady: boolean;
};

type PageDiagnostics = Omit<PageSignals, "createCustomerActionVisible"> & {
  customerFormOpen: boolean;
};

const CHROME_STARTUP_TIMEOUT_MS = 30_000;

export function sanitizePageUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

export function classifyAppSheetAuth(
  targetUrl: string,
  currentUrl: string,
  signals: PageSignals,
): AppSheetAuthState {
  if (!targetUrl) return "not-configured";

  let target: URL;
  let current: URL;
  try {
    target = new URL(targetUrl);
    current = new URL(currentUrl);
  } catch {
    return "target-not-loaded";
  }

  const identityProvider =
    /(^|\.)accounts\.google\.com$/i.test(current.hostname) ||
    /(^|\.)login\.microsoftonline\.com$/i.test(current.hostname) ||
    /(^|\.)accounts\.live\.com$/i.test(current.hostname);
  const loginRoute = /\/(sign[-_]?in|log[-_]?in|login|account\/login)(\/|$)/i.test(
    current.pathname,
  );
  if (identityProvider || loginRoute || signals.loginFormVisible) return "login-required";
  if (current.origin !== target.origin || signals.readyState !== "complete") {
    return "target-not-loaded";
  }
  return signals.appSurfaceVisible &&
    (signals.customerFormReady || signals.createCustomerActionVisible)
    ? "authenticated"
    : "unknown";
}

function applicationProfileDirectory(): string {
  const home = homedir();
  if (process.platform === "darwin") {
    return join(home, "Library", "Application Support", "AUTO APPSHEET - VINFAST DL", "Chrome");
  }
  if (process.platform === "win32") {
    return join(
      process.env["LOCALAPPDATA"] || join(home, "AppData", "Local"),
      "AUTO APPSHEET - VINFAST DL",
      "Chrome",
    );
  }
  return join(
    process.env["XDG_CONFIG_HOME"] || join(home, ".config"),
    "auto-appsheet-vinfast-dl",
    "chrome",
  );
}

function defaultChromeCandidates(): string[] {
  if (process.platform === "darwin") {
    return [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      join(homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    ];
  }
  if (process.platform === "win32") {
    return [
      process.env["PROGRAMFILES"] &&
        join(process.env["PROGRAMFILES"], "Google/Chrome/Application/chrome.exe"),
      process.env["PROGRAMFILES(X86)"] &&
        join(process.env["PROGRAMFILES(X86)"], "Google/Chrome/Application/chrome.exe"),
      process.env["LOCALAPPDATA"] &&
        join(process.env["LOCALAPPDATA"], "Google/Chrome/Application/chrome.exe"),
    ].filter((candidate): candidate is string => Boolean(candidate));
  }
  const pathEntries = (process.env["PATH"] || "").split(delimiter);
  return pathEntries.flatMap((entry) =>
    ["google-chrome", "google-chrome-stable", "chrome", "chromium", "chromium-browser"].map(
      (name) => join(entry, name),
    ),
  );
}

async function resolveChromeExecutable(): Promise<string> {
  for (const candidate of defaultChromeCandidates()) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next standard Chrome installation path.
    }
  }
  throw new Error("Hãy cài Google Chrome để ứng dụng có thể mở AppSheet.");
}

export function validateTargetUrl(value: string): string {
  if (!value.trim()) return "";

  let target: URL;
  try {
    target = new URL(value.trim());
  } catch {
    throw new Error("Địa chỉ website mục tiêu không hợp lệ.");
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    throw new Error("Website mục tiêu phải dùng HTTP hoặc HTTPS.");
  }
  if (target.username || target.password) {
    throw new Error("Không đưa thông tin đăng nhập vào địa chỉ website.");
  }
  const loopback =
    target.hostname === "localhost" ||
    (isIP(target.hostname) === 4 && target.hostname.startsWith("127.")) ||
    target.hostname === "::1";
  if (target.protocol === "http:" && !loopback) {
    throw new Error("Website ngoài máy này phải sử dụng HTTPS.");
  }
  return target.href;
}

export class ChromeControl {
  private context: BrowserContext | null = null;
  private managedPage: Page | null = null;
  private targetUrl = "";
  private loginBrowser: ChildProcess | null = null;

  get profilePath(): string {
    return applicationProfileDirectory();
  }

  get automationCheckpointPath(): string {
    return join(dirname(this.profilePath), "automation-checkpoint.json");
  }

  get backupCheckpointPath(): string {
    return join(dirname(this.profilePath), "customer-backup.json");
  }

  private async isProfileLocked(): Promise<boolean> {
    try {
      await lstat(join(this.profilePath, "SingletonLock"));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  }

  private isConnected(): boolean {
    if (!this.context) return false;
    const browser = this.context.browser();
    return browser?.isConnected() ?? false;
  }

  async status(): Promise<ChromeStatus> {
    const connected = this.isConnected();
    const profileInUse =
      !connected && (Boolean(this.loginBrowser) || (await this.isProfileLocked()));
    const pages = connected
      ? this.context?.pages().filter((candidate) => !candidate.isClosed())
      : [];
    const targetPage = pages?.find((candidate) => {
      if (!this.targetUrl || candidate !== this.managedPage) return false;
      try {
        return new URL(candidate.url()).origin === new URL(this.targetUrl).origin;
      } catch {
        return false;
      }
    });
    const authPage = pages?.find((candidate) => {
      try {
        const url = new URL(candidate.url());
        return (
          /(^|\.)accounts\.google\.com$/i.test(url.hostname) ||
          /(^|\.)login\.microsoftonline\.com$/i.test(url.hostname) ||
          /(^|\.)accounts\.live\.com$/i.test(url.hostname)
        );
      } catch {
        return false;
      }
    });
    const page = authPage ?? targetPage ?? pages?.at(-1);
    let targetLoaded = false;
    let appSheetAuthState: AppSheetAuthState = "unknown";
    let appSurfaceDetected = false;
    let customerFormOpen = false;
    let automationReady = false;
    let currentPageTitle = "";
    let pageDiagnosticError = "";
    if (page) {
      try {
        const addCustomer = addCustomerButton(page);
        const [title, diagnostics, addCustomerCount] = await Promise.all([
          page.title(),
          page.evaluate<PageDiagnostics>(() => {
            const isVisible = (element: Element): boolean => {
              const style = window.getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              return (
                style.display !== "none" &&
                style.visibility !== "hidden" &&
                rect.width > 0 &&
                rect.height > 0
              );
            };
            const loginFormVisible = [
              ...document.querySelectorAll(
                'input[type="password"], input[autocomplete="username"], input[autocomplete="current-password"]',
              ),
            ].some(isVisible);
            const appSurfaceMarkersVisible = [
              "[data-app-id]",
              "[data-appsheet-app-id]",
              "[data-view-name]",
              '[data-testid*="app-view" i]',
              "#appView",
              ".appview",
              '[role="grid"]',
              '[role="table"]',
            ].some((selector) => [...document.querySelectorAll(selector)].some(isVisible));
            const customerFormFieldsVisible = [
              'input[aria-label="Mã KH"]',
              'input[aria-label="SĐT KH"]',
              'input[aria-label="Tên khách hàng"]',
            ].filter((selector) => [...document.querySelectorAll(selector)].some(isVisible)).length;
            const saveActionVisible = [
              ...document.querySelectorAll('button, [role="button"]'),
            ].some(
              (element) =>
                isVisible(element) &&
                (element.getAttribute("aria-label") === "Lưu" ||
                  element.textContent?.trim() === "Lưu"),
            );
            const customerFormFieldCount = [
              'input[aria-label="Mã KH"]',
              'input[aria-label="SĐT KH"]',
              'input[aria-label="Tên khách hàng"]',
              'input[aria-label="Loại xe"]',
              'input[aria-label="Màu xe"]',
              'input[aria-label="Tình trạng khách hàng"]',
              'input[aria-label="Huyện / TP"]',
            ].filter((selector) => [...document.querySelectorAll(selector)].some(isVisible)).length;
            const appSurfaceVisible =
              appSurfaceMarkersVisible || (customerFormFieldsVisible >= 2 && saveActionVisible);
            return {
              readyState: document.readyState,
              loginFormVisible,
              appSurfaceVisible,
              customerFormReady: customerFormFieldCount === 7 && saveActionVisible,
              customerFormOpen: customerFormFieldCount === 7 && saveActionVisible,
            };
          }),
          addCustomer.count(),
        ]);
        const createCustomerActionVisible =
          addCustomerCount === 1 && (await addCustomer.isEnabled({ timeout: 1000 }));
        const signals: PageSignals = {
          ...diagnostics,
          appSurfaceVisible: diagnostics.appSurfaceVisible || createCustomerActionVisible,
          createCustomerActionVisible,
        };
        currentPageTitle = title;
        const currentUrl = page.url();
        const targetPageReady = Boolean(targetPage === page && signals.readyState === "complete");
        targetLoaded = targetPageReady;
        appSurfaceDetected = signals.appSurfaceVisible;
        customerFormOpen = diagnostics.customerFormOpen;
        appSheetAuthState = classifyAppSheetAuth(this.targetUrl, currentUrl, signals);
        automationReady =
          connected &&
          targetPageReady &&
          !signals.loginFormVisible &&
          appSheetAuthState === "authenticated" &&
          !customerFormOpen &&
          signals.createCustomerActionVisible;
      } catch {
        targetLoaded = false;
        appSheetAuthState = this.targetUrl ? "unknown" : "not-configured";
        pageDiagnosticError = "Playwright không đọc được nội dung tab đang chọn.";
      }
    }
    return {
      available: true,
      connected,
      manualChromeRunning: Boolean(this.loginBrowser),
      profileInUse,
      targetLoaded,
      targetConfigured: Boolean(this.targetUrl),
      appSurfaceDetected,
      customerFormOpen,
      automationReady,
      currentPageUrl: page ? sanitizePageUrl(page.url()) : "",
      currentPageTitle,
      pageDiagnosticError,
      controlledPageCount: pages?.length ?? 0,
      appSheetAuthState,
    };
  }

  async automationPage(): Promise<Page> {
    if (!this.isConnected() || !this.context) {
      throw new Error("Chrome do AUTO APPSHEET quản lý chưa kết nối.");
    }
    if (!this.targetUrl) throw new Error("Chưa cấu hình website AppSheet mục tiêu.");

    const targetOrigin = new URL(this.targetUrl).origin;
    const page = this.context.pages().find((candidate) => {
      if (candidate.isClosed() || candidate !== this.managedPage) return false;
      try {
        return new URL(candidate.url()).origin === targetOrigin;
      } catch {
        return false;
      }
    });
    if (!page) throw new Error("Không tìm thấy tab AppSheet đang được Playwright quản lý.");
    return page;
  }

  private async ensureManagedContext(): Promise<BrowserContext> {
    if (!this.isConnected() || !this.context) {
      if (this.loginBrowser || (await this.isProfileLocked())) {
        throw new Error("Hãy thoát Chrome dùng để đăng nhập rồi bấm Chạy lại.");
      }
      const executablePath = await resolveChromeExecutable();
      try {
        this.context = await chromium.launchPersistentContext(this.profilePath, {
          executablePath,
          headless: false,
          timeout: CHROME_STARTUP_TIMEOUT_MS,
          // Reuse the credential store of the Chrome profile used for manual sign-in.
          ignoreDefaultArgs: ["--password-store=basic", "--use-mock-keychain"],
        });
      } catch (error) {
        if (error instanceof errors.TimeoutError) {
          throw new Error(
            "Chrome chưa sẵn sàng sau 30 giây. Hãy kiểm tra cửa sổ Chrome và xác nhận hộp thoại Chuỗi khóa nếu macOS hiển thị, rồi bấm Chạy lại.",
          );
        }
        throw new Error(
          "Không mở được Chrome của AUTO APPSHEET. Hãy thoát cửa sổ Chrome dùng để đăng nhập rồi bấm Chạy lại.",
        );
      }
      this.targetUrl = "";
      this.managedPage = null;
    }
    return this.context;
  }

  private async openManagedPage(target: string, timeout: number): Promise<Page> {
    const targetUrl = validateTargetUrl(target);
    if (!targetUrl) throw new Error("Hãy nhập link AppSheet trong Cài đặt.");
    const context = await this.ensureManagedContext();

    if (!this.managedPage || this.managedPage.isClosed()) {
      this.managedPage = await context.newPage();
      this.targetUrl = "";
    }
    const page = this.managedPage;
    if (this.targetUrl !== targetUrl) {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout });
      this.targetUrl = targetUrl;
    }
    return page;
  }

  async openCustomerUpdatePage(url: string, timeout: number): Promise<Page> {
    return this.openManagedPage(url, timeout);
  }

  async openBackupPage(url: string, timeout: number): Promise<Page> {
    const context = await this.ensureManagedContext();
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1600, height: 1000 });
      await page.goto(url, { waitUntil: "domcontentloaded", timeout });
      return page;
    } catch {
      await page.close().catch(() => undefined);
      throw new Error("Không tải được Báo cáo AppSheet trong thời gian chờ.");
    }
  }

  async prepareAutomation(target: string, timeout: number): Promise<ChromeStatus> {
    const page = await this.openManagedPage(target, timeout);
    const targetUrl = this.targetUrl;
    const status = await this.status();
    if (
      status.automationReady ||
      status.appSheetAuthState === "login-required" ||
      status.customerFormOpen
    )
      return status;
    if (new URL(page.url()).origin === new URL(targetUrl).origin) {
      await revealAddCustomerButton(page, Math.min(timeout, 3000)).catch(() => undefined);
    }
    await addCustomerButton(page)
      .waitFor({ state: "visible", timeout })
      .catch(() => undefined);
    return this.status();
  }

  async openManualLogin(options: ChromeLaunchOptions): Promise<ChromeActionResult> {
    const targetUrl = validateTargetUrl(options.targetUrl);
    if (!targetUrl) throw new Error("Hãy nhập link AppSheet trong Cài đặt.");
    if (this.context) await this.disconnect();
    const executable = await resolveChromeExecutable();
    // Chrome forwards the request to the process already using this profile.
    const browser = spawn(
      executable,
      [`--user-data-dir=${this.profilePath}`, "--new-window", targetUrl],
      {
        stdio: "ignore",
        detached: true,
      },
    );
    this.loginBrowser ??= browser;
    browser.once("exit", () => {
      if (this.loginBrowser === browser) this.loginBrowser = null;
    });
    await new Promise<void>((resolve, reject) => {
      browser.once("spawn", resolve);
      browser.once("error", () => {
        if (this.loginBrowser === browser) this.loginBrowser = null;
        reject(new Error("Không mở được Chrome để đăng nhập thủ công."));
      });
    });
    browser.unref();
    this.targetUrl = targetUrl;
    return {
      status: await this.status(),
      message: "Hãy đăng nhập AppSheet, thoát Chrome rồi bấm Chạy trên Tổng quan.",
    };
  }

  async check(): Promise<ChromeActionResult> {
    const status = await this.status();
    return {
      status,
      message: !status.connected
        ? "UNKNOWN — AUTO APPSHEET chưa hỗ trợ kết nối vào phiên Chrome thông thường để kiểm tra AppSheet."
        : status.appSheetAuthState === "authenticated"
          ? "Đã xác minh quyền truy cập ứng dụng AppSheet trong tab được kết nối."
          : "UNKNOWN — Chưa xác minh được đăng nhập và quyền truy cập AppSheet.",
    };
  }

  async inspectPage(): Promise<ChromePageInspection> {
    if (!this.isConnected() || !this.context) {
      throw new Error("Chưa có tab Playwright đang được AUTO APPSHEET điều khiển.");
    }

    const pages = this.context.pages().filter((candidate) => !candidate.isClosed());
    const targetPage = pages.find((candidate) => {
      if (!this.targetUrl) return false;
      try {
        return new URL(candidate.url()).origin === new URL(this.targetUrl).origin;
      } catch {
        return false;
      }
    });
    const page = targetPage ?? pages.at(-1);
    if (!page) throw new Error("Chrome đang kết nối nhưng không có tab để khảo sát.");

    const [title, inspection] = await Promise.all([
      page.title(),
      page.evaluate(() => {
        const isVisible = (element: Element): boolean => {
          const style = window.getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            rect.width > 0 &&
            rect.height > 0
          );
        };
        const labelFor = (element: Element): string => {
          const labelledBy = element.getAttribute("aria-labelledby");
          const referencedLabels = labelledBy
            ? labelledBy
                .split(/\s+/)
                .map((id) => document.getElementById(id)?.textContent?.trim() || "")
                .filter(Boolean)
                .join(" ")
            : "";
          const explicitLabel =
            element instanceof HTMLInputElement ||
            element instanceof HTMLSelectElement ||
            element instanceof HTMLTextAreaElement
              ? Array.from(element.labels ?? [])
                  .map((label) => label.textContent?.trim() || "")
                  .filter(Boolean)
                  .join(" ")
              : "";
          return (
            element.getAttribute("aria-label") ||
            referencedLabels ||
            explicitLabel ||
            element.getAttribute("placeholder") ||
            ""
          ).slice(0, 100);
        };
        const describeField = (element: Element) => ({
          tag: element.tagName.toLowerCase(),
          type:
            element instanceof HTMLInputElement ? element.type : element.getAttribute("type") || "",
          id: element.id.slice(0, 100),
          name: element.getAttribute("name")?.slice(0, 100) || "",
          role: element.getAttribute("role") || "",
          label: labelFor(element),
          placeholder: element.getAttribute("placeholder")?.slice(0, 100) || "",
          required:
            element instanceof HTMLInputElement ||
            element instanceof HTMLSelectElement ||
            element instanceof HTMLTextAreaElement
              ? element.required
              : element.getAttribute("aria-required") === "true",
        });
        const fieldSelector =
          'input, textarea, select, [role="combobox"], [contenteditable="true"]';
        const actionSelector = 'button, [role="button"], input[type="submit"]';
        const messages = Array.from(
          document.querySelectorAll(
            '[role="alert"], [role="status"], [aria-live="polite"], [aria-live="assertive"], .MuiSnackbar-root, .MuiAlert-message',
          ),
        )
          .filter(isVisible)
          .map((element) => (element.textContent || "").normalize("NFC").toLocaleLowerCase("vi-VN"))
          .join(" ");
        const tables = Array.from(document.querySelectorAll("table"))
          .filter(isVisible)
          .slice(0, 10)
          .map((table) => ({
            headers: Array.from(table.querySelectorAll("thead th"))
              .slice(0, 30)
              .map((cell) => cell.textContent?.trim().slice(0, 80) || ""),
            rowCount: table.querySelectorAll("tbody tr").length,
          }));
        return {
          readyState: document.readyState,
          invalidFields: Array.from(document.querySelectorAll(fieldSelector))
            .filter(
              (element) =>
                isVisible(element) &&
                (element.getAttribute("aria-invalid") === "true" ||
                  (element instanceof HTMLInputElement && !element.validity.valid)),
            )
            .map(labelFor)
            .filter(Boolean)
            .slice(0, 40),
          saveSignals: {
            success:
              /(saved successfully|successfully saved|đã lưu thành công|đã thêm thành công|record saved)/i.test(
                messages,
              ),
            duplicate: /(duplicate|already exists|trùng mã|trùng khách|đã tồn tại)/i.test(messages),
            failure: /(error|failed|invalid|required|lỗi|không hợp lệ|bắt buộc)/i.test(messages),
          },
          headings: Array.from(document.querySelectorAll("h1, h2, h3"))
            .filter(isVisible)
            .slice(0, 20)
            .map((heading) => heading.textContent?.trim().slice(0, 100) || ""),
          forms: Array.from(document.querySelectorAll("form"))
            .filter(isVisible)
            .slice(0, 10)
            .map((form) => ({
              label: labelFor(form),
              fields: Array.from(form.querySelectorAll(fieldSelector))
                .filter(isVisible)
                .slice(0, 40)
                .map(describeField),
            })),
          controls: Array.from(document.querySelectorAll(fieldSelector))
            .filter((element) => isVisible(element) && !element.closest("form"))
            .slice(0, 60)
            .map(describeField),
          actions: Array.from(document.querySelectorAll(actionSelector))
            .filter(isVisible)
            .slice(0, 80)
            .map((action) => ({
              tag: action.tagName.toLowerCase(),
              role: action.getAttribute("role") || "",
              label: (
                action.getAttribute("aria-label") ||
                action.getAttribute("title") ||
                action.textContent?.trim() ||
                ""
              ).slice(0, 100),
            })),
          tables,
          frames: Array.from(document.querySelectorAll("iframe"))
            .filter(isVisible)
            .slice(0, 20)
            .map((frame) => ({
              name: frame.name.slice(0, 100),
              url: (() => {
                try {
                  return sanitizePageUrl(frame.src);
                } catch {
                  return "";
                }
              })(),
            })),
        };
      }),
    ]);

    return {
      url: sanitizePageUrl(page.url()),
      title: title.slice(0, 100),
      ...inspection,
    };
  }

  async inspectDropdownOptions(field: string): Promise<ChromeDropdownInspection> {
    const dropdownFields = new Set(["Loại xe", "Màu xe", "Tình trạng khách hàng", "Huyện / TP"]);
    if (!dropdownFields.has(field)) {
      throw new Error("Trường dropdown không nằm trong danh sách AppSheet đã khảo sát.");
    }
    if (!this.isConnected() || !this.context) {
      throw new Error("Chưa có tab Playwright đang được AUTO APPSHEET điều khiển.");
    }

    const page = this.context.pages().find((candidate) => !candidate.isClosed());
    if (!page) throw new Error("Chrome đang kết nối nhưng không có tab để khảo sát.");
    const control = page.locator(`input[aria-label="${field}"]`);
    if ((await control.count()) !== 1 || !(await control.isVisible())) {
      throw new Error(`Không xác định được duy nhất dropdown “${field}” đang hiển thị.`);
    }

    await control.click();
    const optionsLocator = page.locator('[role="option"]');
    await optionsLocator.first().waitFor({ state: "visible", timeout: 5_000 });
    const options = await optionsLocator.evaluateAll((elements) =>
      elements
        .filter((element) => {
          const style = window.getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            rect.width > 0 &&
            rect.height > 0
          );
        })
        .map((element) => element.textContent?.trim() || "")
        .filter(Boolean)
        .slice(0, 100),
    );
    await page.keyboard.press("Escape");
    if (options.length === 0) {
      throw new Error(`Dropdown “${field}” không hiển thị lựa chọn nào.`);
    }
    return { field, options };
  }

  async disconnect(): Promise<ChromeActionResult> {
    const context = this.context;
    if (!context) {
      return { status: await this.status(), message: "Chrome đã ngắt kết nối." };
    }

    await context.close();
    if (this.context === context) this.context = null;
    return {
      status: await this.status(),
      message: "Đã đóng trình duyệt do AUTO APPSHEET mở.",
    };
  }
}
