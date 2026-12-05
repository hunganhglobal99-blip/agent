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

  constructor(
    private readonly openPage: (url: string, timeout: number) => Promise<Page>,
    private readonly checkpointPath: string,
  ) {}

  get busy(): boolean {
    return Boolean(this.task);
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

  async status(): Promise<BackupStatus> {
    await this.initialize();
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

  async start(input: string, updating = false): Promise<BackupStatus> {
    await this.initialize();
    if (this.task) throw new Error("Đang có một phiên thu thập.");
    const url = customerReportUrl(input);
    const source = createHash("sha256").update(url).digest("hex");
    this.stopRequested = false;
    const resume =
      this.data.source === source &&
      Boolean(this.data.status.updating) === updating &&
      (this.data.status.phase !== "completed" || (!updating && this.data.issues.length > 0));
    this.task = this.run(url, source, resume, updating).finally(() => {
      this.task = undefined;
    });
    return this.status();
  }

  async stop(): Promise<BackupStatus> {
    if (this.task) {
      this.stopRequested = true;
      this.data.status.phase = "stopping";
    }
    return this.status();
  }

  async stopAndWait(): Promise<void> {
    if (!this.task) return;
    this.stopRequested = true;
    await this.task;
  }

  private async run(
    url: string,
    source: string,
    resume: boolean,
    updating: boolean,
  ): Promise<void> {
    let page: Page | undefined;
    const previous = this.data;
    this.data = {
      ...previous,
      status: {
        ...previous.status,
        updating,
        phase: "running",
        message: "Đang mở Báo cáo AppSheet…",
      },
    };
    try {
      page = await this.openPage(url, 30_000);
      const table = reportTable(page);
      const reportNavigation = page
        .getByRole("button", { name: "Báo cáo", exact: true })
        .or(page.getByTitle("Báo cáo", { exact: true }))
        .filter({ visible: true });
      await Promise.race([
        table.first().waitFor({ state: "visible", timeout: 8_000 }),
        reportNavigation.first().waitFor({ state: "visible", timeout: 8_000 }),
      ]).catch(() => undefined);
      const reportView = () => new URLSearchParams(new URL(page!.url()).hash.slice(1)).get("view");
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
      await table.waitFor({ state: "visible", timeout: 15_000 }).catch(async () => {
        const current = new URL(page!.url());
        if (
          !["appsheet.com", "www.appsheet.com"].includes(current.hostname) ||
          /\/(?:login|signin)(?:\/|$)/i.test(current.pathname)
        ) {
          throw new Error("AppSheet yêu cầu đăng nhập. Vào Cài đặt và chọn Đăng nhập bằng Chrome.");
        }
        throw new Error(
          "Không nhận diện được bảng Báo cáo có cột Mã KH. Hãy kiểm tra link Báo cáo.",
        );
      });
      if (!["Báo cáo", "Báo cáo_Detail"].includes(reportView() ?? "")) {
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
          message: "Đang đọc chi tiết khách hàng…",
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
          if (updating ? updateResults.has(code) : customers.has(code) && !issues.has(code))
            continue;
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
            if (!customers.has(code)) customers.set(code, row);
            issues.set(code, "Chưa đọc được chi tiết. Bản sao giữ dữ liệu có ở dòng Báo cáo.");
          }
          await syncCheckpoint();
          if (updating && detail && !this.stopRequested) {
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
      this.data.status.phase = this.stopRequested ? "stopped" : "completed";
      this.data.status.message = this.stopRequested
        ? "Đã dừng. Có thể tiếp tục với cùng link Báo cáo."
        : updating
          ? "Đã duyệt danh sách cập nhật. Kiểm tra các lượt Lưu chưa xác nhận và khách chưa đọc đủ."
          : issues.size
            ? "Đã duyệt danh sách. Các khách chưa đọc đủ được ghi trong tệp Excel."
            : "Đã sao lưu các khách đọc được trong Báo cáo.";
      await syncCheckpoint();
    } catch (error) {
      this.data.status.phase = "failed";
      this.data.status.message =
        (error as NodeJS.ErrnoException | null)?.code === "ENOSPC"
          ? "Ổ đĩa hết chỗ khi lưu tiến độ. Giải phóng dung lượng rồi chọn Tiếp tục thu thập với cùng link Báo cáo."
          : error instanceof Error
            ? error.message
            : "Không thể sao lưu khách hàng.";
    } finally {
      await page?.close().catch(() => undefined);
    }
  }
}
