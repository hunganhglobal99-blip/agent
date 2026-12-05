import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Page } from "playwright-core";

import type { AutomationResult, AutomationSnapshot } from "../types/automation";
import type { AppSettings, CustomerRecord, CustomerStatus } from "../types/customer";
import {
  addCustomerButton,
  revealAddCustomerButton,
  selectInternetSource,
} from "./appsheet-actions";
import { appSheetDistrict, getAutomationSkipReason } from "../services/automation-rules";

const FIELD_SELECTORS = {
  customerCode: 'input[aria-label="Mã KH"]',
  phone: 'input[aria-label="SĐT KH"]',
  name: 'input[aria-label="Tên khách hàng"]',
  vehicleType: 'input[aria-label="Loại xe"]',
  color: 'input[aria-label="Màu xe"]',
  customerStatus: 'input[aria-label="Tình trạng khách hàng"]',
  district: 'input[aria-label="Huyện / TP"]',
} as const;

const DROPDOWN_FIELDS = [
  ["vehicleType", "Loại xe"],
  ["color", "Màu xe"],
  ["customerStatus", "Tình trạng khách hàng"],
  ["district", "Huyện / TP"],
] as const;

const SAVE_TIMEOUT_MS = 60_000;
const SAVE_NOTICE_GRACE_MS = 1_000;
const DUPLICATE_ROW_NOTICE = /there is already a row with the key:/i;

class SkipCustomerError extends Error {}
class OpenCustomerFormError extends Error {}

type PersistedCheckpoint = {
  version: 1;
  snapshot: AutomationSnapshot;
  saveAttempted: boolean;
};

export function eligibleAutomationRecords(records: CustomerRecord[]): CustomerRecord[] {
  return records.filter((record) => record.status === "PENDING");
}

function isRetryablePreSaveError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /net::ERR_|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ERR_NETWORK|network.*(?:failed|error|closed)/i.test(
    message,
  );
}

export class AutomationEngine {
  private snapshot: AutomationSnapshot = {
    phase: "idle",
    total: 0,
    processed: 0,
    currentRecordId: "",
    message: "Automation Engine đã khởi tạo.",
    results: [],
  };

  private paused = false;
  private stopRequested = false;
  private stopReason = "";
  private pauseWaiter: (() => void) | null = null;
  private runPromise: Promise<void> | null = null;
  private initialization: Promise<void> | null = null;
  private saveAttempted = false;

  constructor(
    private readonly getPage: () => Promise<Page>,
    private readonly checkpointPath: string,
  ) {}

  initialize(): Promise<void> {
    this.initialization ??= this.restoreCheckpoint();
    return this.initialization;
  }

  getState(): AutomationSnapshot {
    return structuredClone(this.snapshot);
  }

  async closeEmptyCustomerForm(): Promise<void> {
    const page = await this.getPage();
    if (!(await this.isCreateFormVisible(page))) return;

    const fields = Object.values(FIELD_SELECTORS).map((selector) => page.locator(selector));
    const values = await Promise.all(fields.map((field) => field.inputValue()));
    const duplicateNotice = page.getByText(DUPLICATE_ROW_NOTICE).filter({ visible: true });
    if (values.some((value) => value.trim()) && (await duplicateNotice.count()) !== 1) {
      throw new Error(
        "Form AppSheet đang có dữ liệu nhập dở. Hãy lưu hoặc chọn Không lưu trong AppSheet rồi bấm Chạy.",
      );
    }

    if (!(await this.discardOpenForm(page))) {
      throw new Error("Hãy đóng form đang mở trong AppSheet rồi bấm Chạy.");
    }
  }

  async start(records: CustomerRecord[], settings: AppSettings): Promise<AutomationSnapshot> {
    await this.initialize();
    if (this.runPromise) throw new Error("Automation Engine đang có một phiên xử lý.");

    const page = await this.getPage();
    await this.assertReadyPage(page);

    const queue = eligibleAutomationRecords(records);
    if (queue.length === 0) throw new Error("Không có khách hàng đang chờ để xử lý.");

    this.paused = false;
    this.stopRequested = false;
    this.stopReason = "";
    this.snapshot = {
      phase: "running",
      total: queue.length,
      processed: 0,
      currentRecordId: "",
      message: "Automation đang xử lý tuần tự.",
      results: [],
    };
    await this.persistCheckpoint();
    this.runPromise = this.run(queue, settings, page.url());
    return this.getState();
  }

  async pause(): Promise<AutomationSnapshot> {
    await this.initialize();
    if (this.snapshot.phase !== "running") {
      throw new Error("Chỉ có thể tạm dừng khi automation đang chạy.");
    }
    this.paused = true;
    this.snapshot.phase = "paused";
    this.snapshot.message = "Đã tạm dừng; sẽ không bắt đầu khách tiếp theo.";
    await this.persistCheckpoint();
    return this.getState();
  }

  async resume(): Promise<AutomationSnapshot> {
    await this.initialize();
    if (this.snapshot.phase !== "paused") {
      throw new Error("Automation hiện không ở trạng thái tạm dừng.");
    }
    this.paused = false;
    this.snapshot.phase = "running";
    this.snapshot.message = "Đã tiếp tục xử lý tuần tự.";
    this.pauseWaiter?.();
    this.pauseWaiter = null;
    await this.persistCheckpoint();
    return this.getState();
  }

  async stop(): Promise<AutomationSnapshot> {
    await this.initialize();
    if (!this.runPromise) {
      throw new Error("Không có phiên automation đang hoạt động.");
    }
    this.stopRequested = true;
    this.paused = false;
    this.snapshot.phase = "stopping";
    this.snapshot.message = "Đang dừng an toàn; kết quả thao tác đã gửi sẽ được xác minh.";
    this.stopReason = "Đã dừng theo yêu cầu.";
    this.pauseWaiter?.();
    this.pauseWaiter = null;
    await this.persistCheckpoint();
    return this.getState();
  }

  async stopAndWait(): Promise<void> {
    if (!this.runPromise) return;
    await this.stop();
    await this.runPromise;
  }

  private async restoreCheckpoint(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.checkpointPath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw new Error("Không thể đọc checkpoint automation trên thiết bị.");
    }

    let saved: unknown;
    try {
      saved = JSON.parse(raw) as unknown;
    } catch {
      throw new Error("Checkpoint automation bị hỏng; không thể khôi phục an toàn.");
    }
    if (!saved || typeof saved !== "object") {
      throw new Error("Checkpoint automation không hợp lệ.");
    }
    const checkpoint = saved as Partial<PersistedCheckpoint>;
    if (
      checkpoint.version !== 1 ||
      !checkpoint.snapshot ||
      !Array.isArray(checkpoint.snapshot.results) ||
      typeof checkpoint.snapshot.phase !== "string"
    ) {
      throw new Error("Checkpoint automation không đúng phiên bản hoặc cấu trúc.");
    }

    this.snapshot = checkpoint.snapshot;
    this.saveAttempted = checkpoint.saveAttempted === true;
    if (["running", "paused", "stopping"].includes(this.snapshot.phase)) {
      if (this.saveAttempted && this.snapshot.currentRecordId) {
        this.snapshot.results.push({
          recordId: this.snapshot.currentRecordId,
          status: "UNKNOWN",
          error: "Ứng dụng đóng sau khi gửi Lưu; kết quả chưa xác định và không được tự chạy lại.",
        });
        this.snapshot.processed += 1;
      }
      this.snapshot.phase = "stopped";
      this.snapshot.currentRecordId = "";
      this.snapshot.message = this.saveAttempted
        ? "Đã khôi phục checkpoint; dòng đang lưu được đánh dấu Chưa xác định."
        : "Đã khôi phục checkpoint; các dòng chưa gửi Lưu vẫn ở trạng thái chờ.";
      this.saveAttempted = false;
      await this.persistCheckpoint();
    }
  }

  private async persistCheckpoint(): Promise<void> {
    const checkpoint: PersistedCheckpoint = {
      version: 1,
      snapshot: this.snapshot,
      saveAttempted: this.saveAttempted,
    };
    const temporaryPath = `${this.checkpointPath}.${process.pid}.tmp`;
    try {
      await mkdir(dirname(this.checkpointPath), { recursive: true, mode: 0o700 });
      await writeFile(temporaryPath, JSON.stringify(checkpoint), { mode: 0o600 });
      await rename(temporaryPath, this.checkpointPath);
    } catch {
      throw new Error(`Không thể lưu checkpoint automation trong ${dirname(this.checkpointPath)}.`);
    }
  }

  private async run(
    queue: CustomerRecord[],
    settings: AppSettings,
    customerListUrl: string,
  ): Promise<void> {
    try {
      for (const original of queue) {
        await this.waitUntilRunning();
        if (this.stopRequested) break;

        const record = { ...original };
        this.snapshot.currentRecordId = record.id;
        await this.persistCheckpoint();

        const skipReason = getAutomationSkipReason(record);
        if (skipReason) {
          await this.recordResult(record.id, "SKIPPED", skipReason);
          continue;
        }

        let page: Page | null = null;
        let attempts = 0;
        let prepared = false;
        while (!prepared) {
          try {
            page = await this.getPage();
            await this.openCreateForm(page, settings, customerListUrl);
            await this.fillRecord(page, record, settings);
            prepared = true;
          } catch (error) {
            const reason =
              error instanceof Error ? error.message : "Không thể chuẩn bị dữ liệu trên AppSheet.";
            if (error instanceof OpenCustomerFormError) {
              this.stopRequested = true;
              this.stopReason = reason;
              break;
            }
            const skipped = error instanceof SkipCustomerError;
            const retryable = !skipped && !this.saveAttempted && isRetryablePreSaveError(error);
            if (retryable && attempts < Math.max(0, settings.retryCount)) {
              attempts += 1;
              if (page && !page.isClosed()) {
                try {
                  await this.closeCustomerForm(page);
                } catch (cleanupError) {
                  const cleanupMessage =
                    cleanupError instanceof Error
                      ? cleanupError.message
                      : "Không thể đóng form AppSheet.";
                  await this.recordResult(
                    record.id,
                    "FAILED",
                    `Lỗi mạng trước khi gửi Lưu; không thể thử lại an toàn: ${cleanupMessage}`,
                  );
                  this.stopRequested = true;
                  this.stopReason = "Đã dừng vì không đóng được form AppSheet trước khi thử lại.";
                  break;
                }
              }
              await new Promise((resolve) => setTimeout(resolve, 500 * attempts));
              continue;
            }

            await this.recordResult(record.id, skipped ? "SKIPPED" : "FAILED", reason);
            this.saveAttempted = false;
            if (!page || page.isClosed()) {
              this.stopRequested = true;
              this.stopReason = "Đã dừng vì không còn tab AppSheet hoạt động để tiếp tục an toàn.";
            } else {
              try {
                await this.closeCustomerForm(page);
              } catch (cleanupError) {
                this.stopRequested = true;
                this.stopReason =
                  cleanupError instanceof Error
                    ? `Đã dừng vì không thể tiếp tục an toàn: ${cleanupError.message}`
                    : "Đã dừng vì không thể tiếp tục an toàn trên AppSheet.";
              }
            }
            break;
          }
        }
        if (!prepared) {
          if (this.stopRequested) break;
          continue;
        }

        if (this.stopRequested && page) {
          await this.discardOpenForm(page);
          break;
        }

        this.snapshot.message = "Đang chờ AppSheet xác nhận lưu khách hàng.";
        const result = await this.saveOnce(page!, record, settings);
        await this.recordResult(record.id, result.status, result.error);
        if (result.status === "UNKNOWN") {
          this.snapshot.message = `${result.error} Đang tiếp tục nếu có thể đóng form an toàn.`;
        }
        try {
          if (result.status === "SUCCESS") {
            await page!.locator(FIELD_SELECTORS.customerCode).waitFor({
              state: "hidden",
              timeout: settings.websiteWaitSeconds * 1000,
            });
          } else {
            await this.closeCustomerForm(page!);
          }
        } catch (error) {
          this.stopRequested = true;
          this.stopReason =
            error instanceof Error
              ? `Đã dừng vì không thể tiếp tục an toàn: ${error.message}`
              : "Đã dừng vì không thể tiếp tục an toàn trên AppSheet.";
          await this.persistCheckpoint();
          break;
        }
      }

      if (this.snapshot.phase !== "failed") {
        this.snapshot.phase = this.stopRequested ? "stopped" : "completed";
        this.snapshot.message =
          this.snapshot.phase === "stopped"
            ? this.stopReason || "Đã dừng phiên automation."
            : this.snapshot.results.some((result) => result.status === "UNKNOWN")
              ? "Đã xử lý hết hàng chờ. Các dòng Chưa xác định cần đối chiếu trên AppSheet."
              : "Đã xử lý hết các dòng trong hàng chờ.";
      }
      await this.persistCheckpoint();
    } catch (error) {
      this.snapshot.phase = "failed";
      this.snapshot.message = error instanceof Error ? error.message : "Automation Engine gặp lỗi.";
      try {
        await this.persistCheckpoint();
      } catch {
        this.snapshot.message += " Không thể ghi checkpoint cuối cùng.";
      }
    } finally {
      this.snapshot.currentRecordId = "";
      this.pauseWaiter?.();
      this.pauseWaiter = null;
      this.runPromise = null;
    }
  }

  private async waitUntilRunning(): Promise<void> {
    while (this.paused && !this.stopRequested) {
      await new Promise<void>((resolve) => {
        this.pauseWaiter = resolve;
      });
    }
  }

  private async assertReadyPage(page: Page): Promise<void> {
    if (page.isClosed()) throw new Error("Tab AppSheet đã đóng.");
    const formOpen = await this.isCreateFormVisible(page);
    if (formOpen) {
      throw new Error("Form đang mở. Hãy đóng form trước khi chạy hàng loạt.");
    }
    const createAction = addCustomerButton(page);
    if ((await createAction.count()) !== 1 || !(await createAction.isEnabled({ timeout: 1000 }))) {
      throw new Error("Không tìm thấy thao tác “Thêm khách hàng mới” trên tab AppSheet.");
    }
  }

  private async isCreateFormVisible(page: Page): Promise<boolean> {
    const fields = await Promise.all(
      Object.values(FIELD_SELECTORS).map(async (selector) => {
        const locator = page.locator(selector);
        return (await locator.count()) === 1 && (await locator.isVisible());
      }),
    );
    return fields.every(Boolean);
  }

  private async openCreateForm(
    page: Page,
    settings: AppSettings,
    customerListUrl: string,
  ): Promise<void> {
    if (await this.isCreateFormVisible(page)) return;
    const action = addCustomerButton(page);
    const timeout = settings.websiteWaitSeconds * 1000;
    try {
      await revealAddCustomerButton(page, Math.min(timeout, 3000)).catch(() => undefined);
      const currentUrl = page.url();
      if (
        currentUrl !== customerListUrl &&
        new URL(currentUrl).origin === new URL(customerListUrl).origin &&
        (await action.count()) === 0 &&
        !(await page.locator(FIELD_SELECTORS.customerCode).isVisible())
      ) {
        await page.goto(customerListUrl, { waitUntil: "domcontentloaded", timeout });
        await revealAddCustomerButton(page, Math.min(timeout, 3000)).catch(() => undefined);
      }
      await action.click({ timeout });
      await Promise.all(
        Object.values(FIELD_SELECTORS).map((selector) =>
          page.locator(selector).waitFor({ state: "visible", timeout }),
        ),
      );
    } catch {
      throw new OpenCustomerFormError(
        "Không mở được form Thêm khách hàng mới. Dòng chưa được gửi. Hãy quay về màn hình có nút Thêm khách hàng mới trên AppSheet rồi bấm Chạy.",
      );
    }
  }

  private async closeCustomerForm(page: Page): Promise<void> {
    if (page.isClosed()) throw new Error("Tab AppSheet đã đóng.");
    if (await this.isCreateFormVisible(page)) {
      const discard = page.getByRole("button", { name: "Không lưu", exact: true });
      await discard.waitFor({ state: "visible", timeout: 5_000 }).catch(() => {
        throw new Error("Không thấy nút Không lưu để đóng form khách hàng.");
      });
      if (!(await this.discardOpenForm(page)) || (await this.isCreateFormVisible(page))) {
        throw new Error("Form khách hàng vẫn mở sau khi kết thúc dòng.");
      }
    }
  }

  private async uniqueVisibleField(page: Page, selector: string, label: string) {
    const locator = page.locator(selector);
    if ((await locator.count()) !== 1 || !(await locator.isVisible())) {
      throw new Error(`Không xác định được duy nhất trường “${label}” đang hiển thị.`);
    }
    return locator;
  }

  private async selectDropdown(
    page: Page,
    key: (typeof DROPDOWN_FIELDS)[number][0],
    label: string,
    value: string,
    timeoutSeconds: number,
  ): Promise<string> {
    const field = await this.uniqueVisibleField(page, FIELD_SELECTORS[key], label);
    const vehicleModel = key === "vehicleType" ? /^VF\s*(\d+)$/i.exec(value.trim()) : null;
    const escapedValue = value.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const optionName = vehicleModel
      ? new RegExp(`^VF\\s*${vehicleModel[1]}$`, "iu")
      : new RegExp(`^${escapedValue.replace(/\s+/g, "\\s+")}$`, "iu");

    await field.click();
    await field.fill(vehicleModel ? `VF${vehicleModel[1]}` : value);
    const popupSelector = await field.evaluate((input) => {
      const popupId = input.getAttribute("aria-controls");
      return popupId ? `#${CSS.escape(popupId)}` : null;
    });
    const optionRoot = popupSelector ? page.locator(popupSelector) : page;
    const matchingOption = optionRoot
      .getByRole("option", { name: optionName })
      .filter({ visible: true });
    const waitForMatch = async () => {
      try {
        await matchingOption.first().waitFor({ state: "visible", timeout: timeoutSeconds * 1000 });
        return true;
      } catch (error) {
        if (!(error instanceof Error) || error.name !== "TimeoutError") throw error;
        return false;
      }
    };

    let found = await waitForMatch();
    if (!found && key === "district") {
      await field.fill("");
      found = await waitForMatch();
    }
    if (!found) {
      throw new SkipCustomerError(`Dropdown “${label}” không tìm thấy lựa chọn khớp “${value}”.`);
    }
    if ((await matchingOption.count()) !== 1) {
      throw new SkipCustomerError(`Dropdown “${label}” có nhiều lựa chọn khớp “${value}”.`);
    }
    await matchingOption.click({ timeout: timeoutSeconds * 1000 });
    const selected = (await field.inputValue()).trim();
    if (!optionName.test(selected)) {
      throw new SkipCustomerError(
        `Không xác nhận được lựa chọn “${value}” trong trường “${label}”.`,
      );
    }
    return selected;
  }

  private async fillRecord(
    page: Page,
    record: CustomerRecord,
    settings: AppSettings,
  ): Promise<void> {
    const textFields = [
      [FIELD_SELECTORS.phone, "SĐT KH", record.phone],
      [FIELD_SELECTORS.customerCode, "Mã KH", record.customerCode],
      [FIELD_SELECTORS.name, "Tên khách hàng", record.name],
    ] as const;

    for (const [selector, label, value] of textFields) {
      if (!value.trim()) throw new Error(`Thiếu dữ liệu bắt buộc cho trường “${label}”.`);
      const field = await this.uniqueVisibleField(page, selector, label);
      await field.fill(value);
    }

    for (const [key, label] of DROPDOWN_FIELDS) {
      const selectedValue = await this.selectDropdown(
        page,
        key,
        label,
        key === "district" ? appSheetDistrict(record.district) : record[key],
        settings.dropdownWaitSeconds,
      );
      record[key] = selectedValue;
    }

    await selectInternetSource(page);

    for (const [selector, label, expected] of textFields) {
      const field = await this.uniqueVisibleField(page, selector, label);
      if ((await field.inputValue()).trim() !== expected.trim()) {
        throw new Error(`Giá trị trường “${label}” không khớp dữ liệu cần nhập.`);
      }
    }
    for (const [key, label] of DROPDOWN_FIELDS) {
      const field = await this.uniqueVisibleField(page, FIELD_SELECTORS[key], label);
      if ((await field.inputValue()).trim() !== record[key].trim()) {
        throw new Error(`Giá trị dropdown “${label}” không khớp dữ liệu cần nhập.`);
      }
    }
  }

  private async readSaveSignals(
    page: Page,
    record: CustomerRecord,
  ): Promise<{
    duplicate: boolean;
    failure: boolean;
    success: boolean;
    formOpen: boolean;
    validationError: string;
  }> {
    const signals = await page.evaluate(({ customerCode, phone }) => {
      const candidates = [
        ...document.querySelectorAll(
          '[role="alert"], [role="status"], [aria-live="polite"], [aria-live="assertive"], .MuiSnackbar-root, .MuiAlert-message',
        ),
      ];
      const messages = candidates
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
        .join(" ")
        .normalize("NFC")
        .toLocaleLowerCase("vi-VN");
      const invalidFields = Array.from(
        document.querySelectorAll(
          "input[aria-invalid=true], textarea[aria-invalid=true], select[aria-invalid=true]",
        ),
      )
        .map(
          (field) =>
            field.getAttribute("aria-label") ||
            field.getAttribute("name") ||
            field.getAttribute("placeholder") ||
            "trường dữ liệu",
        )
        .slice(0, 10);
      const formOpen = [
        'input[aria-label="Mã KH"]',
        'input[aria-label="SĐT KH"]',
        'input[aria-label="Tên khách hàng"]',
        'input[aria-label="Loại xe"]',
        'input[aria-label="Màu xe"]',
        'input[aria-label="Tình trạng khách hàng"]',
        'input[aria-label="Huyện / TP"]',
      ].some((selector) =>
        Array.from(document.querySelectorAll(selector)).some((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== "hidden"
          );
        }),
      );
      const visibleText = document.body?.innerText || "";
      return {
        formOpen,
        duplicate: /(duplicate|already exists|trùng mã|trùng khách|đã tồn tại)/i.test(messages),
        failure:
          invalidFields.length > 0 ||
          /(error|failed|invalid|required|lỗi|không hợp lệ|bắt buộc)/i.test(messages),
        success:
          /(saved successfully|successfully saved|đã lưu thành công|đã thêm thành công|record saved)/i.test(
            messages,
          ) ||
          (!formOpen && visibleText.includes(customerCode) && visibleText.includes(phone)),
        validationError:
          invalidFields.length > 0
            ? `AppSheet đánh dấu dữ liệu không hợp lệ tại: ${invalidFields.join(", ")}.`
            : "",
      };
    }, record);
    const duplicateNotice = page.getByText(DUPLICATE_ROW_NOTICE).filter({ visible: true });
    return { ...signals, duplicate: signals.duplicate || (await duplicateNotice.count()) > 0 };
  }

  private async saveOnce(
    page: Page,
    record: CustomerRecord,
    settings: AppSettings,
  ): Promise<{ status: CustomerStatus; error: string }> {
    let previousSignals = await this.readSaveSignals(page, record);
    const clearNoticeDeadline = Date.now() + 5_000;
    while (
      !previousSignals.validationError &&
      (previousSignals.duplicate || previousSignals.failure || previousSignals.success) &&
      Date.now() < clearNoticeDeadline
    ) {
      await page.waitForTimeout(250);
      previousSignals = await this.readSaveSignals(page, record);
    }
    if (previousSignals.formOpen && previousSignals.duplicate) {
      const duplicateNotice = page.getByText(DUPLICATE_ROW_NOTICE).filter({ visible: true });
      if (
        (await duplicateNotice.count()) === 1 &&
        (await duplicateNotice.textContent())?.includes(record.customerCode)
      ) {
        return { status: "DUPLICATE", error: "AppSheet thông báo mã khách hàng đã tồn tại." };
      }
    }
    if (previousSignals.validationError) {
      return { status: "FAILED", error: previousSignals.validationError };
    }
    if (previousSignals.duplicate || previousSignals.failure || previousSignals.success) {
      return {
        status: "FAILED",
        error: "AppSheet còn thông báo từ trước khi lưu. Dòng này chưa được gửi.",
      };
    }
    const save = page.getByRole("button", { name: "Lưu", exact: true });
    if ((await save.count()) !== 1 || !(await save.isVisible()) || !(await save.isEnabled())) {
      return {
        status: "FAILED",
        error: "Không xác định được duy nhất nút Lưu đang sẵn sàng.",
      };
    }

    this.saveAttempted = true;
    try {
      await this.persistCheckpoint();
    } catch (error) {
      this.saveAttempted = false;
      throw error;
    }

    try {
      await save.click();
      const deadline = Date.now() + Math.min(settings.saveWaitSeconds * 1000, SAVE_TIMEOUT_MS);
      const addCustomer = addCustomerButton(page);
      let listReadySince: number | undefined;
      while (Date.now() < deadline) {
        const signals = await this.readSaveSignals(page, record);
        if (signals.duplicate) {
          return { status: "DUPLICATE", error: "AppSheet thông báo mã khách hàng đã tồn tại." };
        }
        if (signals.failure) {
          return {
            status: "FAILED",
            error: signals.validationError || "AppSheet trả về thông báo lỗi khi lưu.",
          };
        }
        if (signals.success) {
          return { status: "SUCCESS", error: "AppSheet xác nhận đã lưu thành công." };
        }
        if (
          !signals.formOpen &&
          (await addCustomer.count()) === 1 &&
          (await addCustomer.isEnabled({ timeout: 500 }))
        ) {
          listReadySince ??= Date.now();
          if (Date.now() - listReadySince >= SAVE_NOTICE_GRACE_MS) {
            return {
              status: "UNKNOWN",
              error: "Form đã đóng. AppSheet chưa xác nhận lưu; cần đối chiếu dòng này.",
            };
          }
        } else {
          listReadySince = undefined;
        }
        await page.waitForTimeout(250);
      }
    } catch {
      return {
        status: "UNKNOWN",
        error: `Không thể xác minh phản hồi sau lần bấm Lưu cho mã ${record.customerCode}; không tự thử lại.`,
      };
    }

    return {
      status: "UNKNOWN",
      error: "Không nhận được xác nhận lưu trong thời gian chờ; không tự thử lại.",
    };
  }

  private async discardOpenForm(page: Page): Promise<boolean> {
    const confirm = page
      .getByRole("dialog")
      .or(page.getByRole("alertdialog"))
      .filter({ hasText: "Không lưu?" })
      .getByRole("button", { name: "Không lưu", exact: true });
    if (await confirm.isVisible()) {
      await confirm.click();
    } else {
      const discard = page.getByRole("button", { name: "Không lưu", exact: true });
      if ((await discard.count()) !== 1 || !(await discard.isVisible())) return false;
      await discard.click();

      const customerCode = page.locator(FIELD_SELECTORS.customerCode);
      await Promise.race([
        confirm.waitFor({ state: "visible", timeout: 5_000 }),
        customerCode.waitFor({ state: "hidden", timeout: 5_000 }),
      ]).catch(() => {
        throw new Error("AppSheet chưa mở xác nhận hoặc đóng form sau khi bấm Không lưu.");
      });
      if (await confirm.isVisible()) await confirm.click();
    }

    await page
      .locator(FIELD_SELECTORS.customerCode)
      .waitFor({ state: "hidden", timeout: 5_000 })
      .catch(() => {
        throw new Error("AppSheet chưa đóng form sau khi xác nhận Không lưu.");
      });
    return true;
  }

  private async discardOpenFormIfSafe(): Promise<void> {
    const page = await this.getPage();
    await this.discardOpenForm(page);
  }

  private async recordResult(
    recordId: string,
    status: CustomerStatus,
    error: string,
  ): Promise<void> {
    this.snapshot.results.push({ recordId, status, error });
    this.snapshot.processed += 1;
    this.snapshot.message = error || `Đã ghi nhận trạng thái ${status}.`;
    this.snapshot.currentRecordId = "";
    this.saveAttempted = false;
    await this.persistCheckpoint();
  }
}
