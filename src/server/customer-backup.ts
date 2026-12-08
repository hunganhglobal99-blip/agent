import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Page } from "playwright-core";
import type { BackupCustomer, BackupStatus, CustomerBackup } from "../types/customer-backup";
import {
  customerReportUrl,
  readCustomerDetail,
  readReportRows,
  reportTable,
  saveCustomerUnchanged,
  scrollReport,
} from "./appsheet-report";

import { appSheetMenuButton } from "./appsheet-actions";

type UpdateResult = "updated" | "unknown";
type Checkpoint = CustomerBackup & { source: string; updateResults?: Record<string, UpdateResult> };
const emptyBackup: Checkpoint = {
  source: "",
  customers: [],
  issues: [],
  status: { phase: "idle", collected: 0, issues: 0, message: "" },
};

export class CustomerBackupJob {
  private data = structuredClone(emptyBackup);
  private initialization?: Promise<void>;
  private task: Promise<void> | undefined;
  private stopRequested = false;
  private deliveryTask: Promise<void> | undefined;

  constructor(
    private readonly openPage: (url: string, timeout: number, updating: boolean) => Promise<Page>,
    private readonly checkpointPath: string,
    private readonly deliverBackup?: (
      backup: CustomerBackup,
    ) => Promise<{ state: "sent" | "failed" | "unconfigured"; message: string }>,
  ) {}

  get busy(): boolean {
    return Boolean(this.task || this.deliveryTask);
  }

  private initialize(): Promise<void> {
    this.initialization ??= this.restore();
    return this.initialization;
  }

  private async restore(): Promise<void> {
    try {
      this.data = JSON.parse(await readFile(this.checkpointPath, "utf8")) as Checkpoint;
      if (["running", "stopping"].includes(this.data.status.phase)) {
        this.data.status.phase = "stopped";
        this.data.status.message = "Phiên trước bị gián đoạn. Có thể tiếp tục với cùng link.";
      }
      if (this.data.status.delivery === "sending") {
        this.data.status.delivery = "failed";
        this.data.status.deliveryMessage =
          "Phiên gửi bị gián đoạn. Kiểm tra Gmail trước khi thử lại.";
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error("Không đọc được dữ liệu sao lưu đã lưu trên máy.");
      }
    }
  }

  private async persist(): Promise<void> {
    const temp = `${this.checkpointPath}.${process.pid}.tmp`;
    await mkdir(dirname(this.checkpointPath), { recursive: true, mode: 0o700 });
    await writeFile(temp, JSON.stringify(this.data), { mode: 0o600 });
    await rename(temp, this.checkpointPath);
  }

  async status(updatingOnly = false): Promise<BackupStatus> {
    await this.initialize();
    if (updatingOnly && !this.data.status.updating) return { ...emptyBackup.status };
    return { ...this.data.status };
  }

  async exportData(): Promise<CustomerBackup> {
    await this.initialize();
    return structuredClone({
      customers: this.data.customers,
      issues: this.data.issues,
      status: this.data.status,
    });
  }

  async start(input: string, updating = false, deliver = true): Promise<BackupStatus> {
    await this.initialize();
    if (this.busy) throw new Error("Đang có một phiên thu thập hoặc gửi Excel.");
    const url = customerReportUrl(input);
    const source = createHash("sha256").update(url).digest("hex");
    this.stopRequested = false;
    const resume =
      this.data.source === source &&
      Boolean(this.data.status.updating) === updating &&
      (this.data.status.phase !== "completed" || (!updating && this.data.issues.length > 0));
    this.task = this.run(updating ? input.trim() : url, source, resume, updating, deliver).finally(
      () => {
        this.task = undefined;
      },
    );
    return this.status();
  }

  async runScheduledUpdate(targetUrl: string): Promise<BackupStatus> {
    await this.start(targetUrl, true, false);
    await this.task;
    return this.status(true);
  }

  async stop(updatingOnly = false): Promise<BackupStatus> {
    await this.initialize();
    if (updatingOnly && !this.data.status.updating) return { ...emptyBackup.status };
    if (this.task && this.data.status.phase === "running") {
      this.stopRequested = true;
      this.data.status.phase = "stopping";
    }
    return this.status();
  }

  async stopAndWait(): Promise<void> {
    this.stopRequested = true;
    await this.task;
    await this.deliveryTask;
  }

  async retryDelivery(): Promise<BackupStatus> {
    await this.initialize();
    if (this.busy || this.data.status.delivery === "sent") return this.status(true);
    if (!this.data.status.updating || this.data.status.phase !== "completed") {
      throw new Error("Chưa có phiên cập nhật hoàn tất để gửi Excel.");
    }
    void this.sendCompletedBackup();
    return this.status(true);
  }

  private sendCompletedBackup(): Promise<void> | undefined {
    const deliver = this.deliverBackup;
    if (!deliver) return;
    const status = this.data.status;
    status.delivery = "sending";
    delete status.deliveryMessage;
    this.deliveryTask = (async () => {
      await this.persist();
      const result = await deliver(await this.exportData());
      status.delivery = result.state;
      status.deliveryMessage = result.message;
      await this.persist();
    })()
      .catch(() => {
        if (status.delivery === "sent") return;
        status.delivery = "failed";
        status.deliveryMessage =
          "Không ghi được trạng thái gửi Excel. Kiểm tra Gmail trước khi thử lại.";
      })
      .finally(() => {
        this.deliveryTask = undefined;
      });
    return this.deliveryTask;
  }

  private async run(
    url: string,
    source: string,
    resume: boolean,
    updating: boolean,
    deliver: boolean,
  ): Promise<void> {
    let page: Page | undefined;
    const previous = this.data;
    this.data = {
      ...previous,
      status: {
        ...previous.status,
        updating,
        phase: "running",
        ...(updating ? { progressPercent: 0 } : {}),
        message: "Đang mở Báo cáo AppSheet…",
      },
    };
    try {
      page = await this.openPage(url, 30_000, updating);
      const table = reportTable(page);
      const reportView = () => new URLSearchParams(new URL(page!.url()).hash.slice(1)).get("view");
      if (updating) {
        const navigation = page
          .getByRole("button", { name: "Báo cáo", exact: true })
          .or(
            page.locator('[role="button"]').filter({
              has: page.locator(".fa-volume-control-phone"),
              hasText: /^\s*Báo cáo\s*$/u,
            }),
          )
          .filter({ visible: true });
        const menu = appSheetMenuButton(page);
        await Promise.any([
          navigation.first().waitFor({ state: "visible", timeout: 15_000 }),
          menu.first().waitFor({ state: "visible", timeout: 15_000 }),
        ]).catch(() => undefined);
        if ((await navigation.count()) === 0 && (await menu.count()) === 1) {
          await menu.click({ timeout: 5_000 });
        }
        await navigation.click({ timeout: 15_000 }).catch(() => {
          throw new Error(
            "Không bấm được nút Báo cáo. Hãy kiểm tra đăng nhập AppSheet và menu trên tab Chrome.",
          );
        });
      } else {
        const reportNavigation = page
          .getByRole("button", { name: "Báo cáo", exact: true })
          .or(page.getByTitle("Báo cáo", { exact: true }))
          .filter({ visible: true });
        await Promise.race([
          table.first().waitFor({ state: "visible", timeout: 8_000 }),
          reportNavigation.first().waitFor({ state: "visible", timeout: 8_000 }),
        ]).catch(() => undefined);
        if ((await table.count()) === 0 && reportView() === "Báo cáo_Detail") {
          const close = page
            .getByRole("button", { name: "Close", exact: true })
            .filter({ visible: true });
          if ((await close.count()) === 1) await close.click({ timeout: 5_000 });
        } else if (
          ((await table.count()) === 0 ||
            !["Báo cáo", "Báo cáo_Detail"].includes(reportView() ?? "")) &&
          (await reportNavigation.count()) === 1
        ) {
          await reportNavigation.click({ timeout: 5_000 });
        }
      }
      await table.waitFor({ state: "visible", timeout: 15_000 }).catch(async () => {
        const current = new URL(page!.url());
        if (
          !["appsheet.com", "www.appsheet.com"].includes(current.hostname) ||
          /\/(?:login|signin)(?:\/|$)/i.test(current.pathname)
        ) {
          throw new Error("AppSheet yêu cầu đăng nhập. Vào Cài đặt và chọn Đăng nhập bằng Chrome.");
        }
        throw new Error(
          updating
            ? "Không tìm thấy bảng có cột Mã KH sau khi bấm Báo cáo."
            : "Không nhận diện được bảng Báo cáo có cột Mã KH. Hãy kiểm tra link Báo cáo.",
        );
      });
      if (!updating && !["Báo cáo", "Báo cáo_Detail"].includes(reportView() ?? "")) {
        throw new Error("Màn hình hiện tại không phải Báo cáo. Hãy kiểm tra lại link.");
      }
      if (this.stopRequested) {
        this.data = previous;
        this.data.status = { ...previous.status, phase: "stopped", message: "Đã dừng thu thập." };
        return;
      }
      const keepBackup = resume || (updating && previous.source === source);
      const customers = new Map<string, BackupCustomer>(
        keepBackup ? previous.customers.map((customer) => [customer["Mã KH"]!, customer]) : [],
      );
      const issues = new Map<string, string>(
        keepBackup ? previous.issues.map(({ code, reason }) => [code, reason]) : [],
      );
      const updateResults = new Map<string, UpdateResult>(
        updating && resume ? Object.entries(previous.updateResults ?? {}) : [],
      );
      const visited = new Set<string>();
      this.data = {
        source,
        customers: [...customers.values()],
        issues: [...issues].map(([code, reason]) => ({ code, reason })),
        status: {
          phase: "running",
          collected: customers.size,
          issues: issues.size,
          updating,
          ...(updating ? { progressPercent: 0 } : {}),
          message: updating
            ? "Đang đếm khách hàng trong Báo cáo…"
            : "Đang đọc chi tiết khách hàng…",
        },
      };
      const syncCheckpoint = async () => {
        this.data.customers = [...customers.values()];
        this.data.issues = [...issues].map(([code, reason]) => ({ code, reason }));
        this.data.status.collected = customers.size;
        this.data.status.issues = issues.size;
        if (updating) {
          this.data.updateResults = Object.fromEntries(updateResults);
          this.data.status.updated = [...updateResults.values()].filter(
            (value) => value === "updated",
          ).length;
          this.data.status.updateIssues = updateResults.size - this.data.status.updated;
        }
        await this.persist();
      };
      const reportCodes = new Set<string>();
      const processedCodes = new Set<string>();
      if (updating) {
        await scrollReport(table, true);
        let stableCount = 0;
        while (!this.stopRequested && stableCount < 3) {
          const previousCount = reportCodes.size;
          for (const row of await readReportRows(table)) reportCodes.add(row["Mã KH"]!);
          const moved = await scrollReport(table);
          stableCount = moved || reportCodes.size !== previousCount ? 0 : stableCount + 1;
          if (stableCount < 3) {
            await new Promise((resolve) => setTimeout(resolve, moved ? 200 : 500));
          }
        }
        if (!this.stopRequested) await scrollReport(table, true);
        this.data.status.message = "Đang đọc chi tiết khách hàng…";
      }
      const markProcessed = (code: string) => {
        reportCodes.add(code);
        processedCodes.add(code);
        this.data.status.progressPercent = Math.min(
          99,
          Math.floor((processedCodes.size / reportCodes.size) * 100),
        );
      };
      let skippedUpdates = 0;
      let stableChecks = 0;
      let passStartCount = 0;
      while (!this.stopRequested && stableChecks < 3) {
        const rows = await readReportRows(table);
        const unseen = rows.filter((row) => !visited.has(row["Mã KH"]!));
        for (const row of unseen) {
          if (this.stopRequested) break;
          const code = row["Mã KH"]!;
          if (visited.has(code)) continue;
          visited.add(code);
          if (updating ? updateResults.has(code) : customers.has(code) && !issues.has(code)) {
            if (updating) markProcessed(code);
            continue;
          }
          let detail: BackupCustomer | undefined;
          try {
            const customer = await readCustomerDetail(page, table, row);
            detail = customer;
            customers.set(code, customer);
            if (customer["SĐT KH"]) {
              issues.delete(code);
            } else {
              issues.set(code, "Chi tiết khách hàng không có SĐT KH.");
            }
          } catch {
            if (page.isClosed() || (await table.count()) !== 1) {
              throw new Error("Bảng Báo cáo không còn mở. Hãy mở lại và tiếp tục thu thập.");
            }
            if (updating) skippedUpdates++;
            if (!customers.has(code)) customers.set(code, row);
            issues.set(code, "Chưa đọc được chi tiết. Bản sao giữ dữ liệu có ở dòng Báo cáo.");
          }
          await syncCheckpoint();
          if (updating && detail && !this.stopRequested) {
            this.data.status.message = `Đang cập nhật khách hàng ${code}…`;
            const saved = await saveCustomerUnchanged(page, table, detail, async () => {
              if (this.stopRequested) return false;
              // Record the attempt before clicking so a restart does not repeat an uncertain save.
              updateResults.set(code, "unknown");
              await syncCheckpoint();
              return !this.stopRequested;
            });
            if (saved) {
              customers.set(code, saved);
              updateResults.set(code, "updated");
              await syncCheckpoint();
            }
          }
          if (updating && !this.stopRequested) markProcessed(code);
        }
        if (this.stopRequested) break;
        const moved = await scrollReport(table);
        stableChecks = moved || unseen.length ? 0 : stableChecks + 1;
        if (
          stableChecks === 3 &&
          updating &&
          visited.size > passStartCount &&
          (await scrollReport(table, true))
        ) {
          passStartCount = visited.size;
          stableChecks = 0;
        }
        await new Promise((resolve) => setTimeout(resolve, moved ? 200 : 500));
      }
      if (updating && !this.stopRequested && updateResults.size === 0) {
        throw new Error(
          skippedUpdates
            ? `Chưa bấm Lưu cho khách hàng nào vì không đọc được chi tiết của ${skippedUpdates} khách trong Báo cáo.`
            : "Báo cáo không có dòng khách hàng có Mã KH để cập nhật.",
        );
      }
      this.data.status.phase = this.stopRequested ? "stopped" : "completed";
      if (updating && !this.stopRequested) this.data.status.progressPercent = 100;
      this.data.status.message = this.stopRequested
        ? "Đã dừng. Có thể tiếp tục từ màn hình cập nhật hoặc thu thập."
        : updating
          ? "Đã duyệt danh sách cập nhật. Kiểm tra các lượt Lưu chưa xác nhận và khách chưa đọc đủ."
          : issues.size
            ? "Đã duyệt danh sách. Các khách chưa đọc đủ được ghi trong tệp Excel."
            : "Đã sao lưu các khách đọc được trong Báo cáo.";
      await syncCheckpoint();
      if (updating && deliver && this.data.status.phase === "completed")
        await this.sendCompletedBackup();
    } catch (error) {
      this.data.status.phase = "failed";
      this.data.status.message =
        (error as NodeJS.ErrnoException | null)?.code === "ENOSPC"
          ? "Ổ đĩa hết chỗ khi lưu tiến độ. Giải phóng dung lượng rồi chọn Tiếp tục thu thập với cùng link Báo cáo."
          : error instanceof Error
            ? error.message
            : "Không thể sao lưu khách hàng.";
    } finally {
      if (!updating) await page?.close().catch(() => undefined);
    }
  }
}
