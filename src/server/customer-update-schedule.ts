import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { CustomerUpdateSchedule } from "../types/customer-backup";
import { customerReportUrl } from "./appsheet-report";
import type { CustomerBackupJob } from "./customer-backup";

type SavedSchedule = CustomerUpdateSchedule & { targetUrl: string };

export class CustomerUpdateScheduler {
  private schedule?: SavedSchedule;
  private initialization?: Promise<void>;

  constructor(private readonly path: string) {}

  private initialize() {
    this.initialization ??= this.restore();
    return this.initialization;
  }

  private async restore() {
    try {
      this.schedule = JSON.parse(await readFile(this.path, "utf8")) as SavedSchedule;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (this.schedule?.phase === "running") {
      await this.save({
        ...this.schedule,
        phase: "failed",
        message: "Ứng dụng đã dừng trong lúc chạy lịch. Hãy kiểm tra kết quả trước khi chạy lại.",
      });
    }
  }

  private async save(schedule: SavedSchedule) {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    const temporaryPath = this.path + ".tmp";
    await writeFile(temporaryPath, JSON.stringify(schedule), { mode: 0o600 });
    await rename(temporaryPath, this.path);
    this.schedule = schedule;
  }

  async status(): Promise<CustomerUpdateSchedule | null> {
    await this.initialize();
    if (!this.schedule) return null;
    const { dueAt, phase, message } = this.schedule;
    return { dueAt, phase, message };
  }

  async create(targetUrl: string) {
    await this.initialize();
    customerReportUrl(targetUrl);
    if (this.schedule?.phase === "scheduled" || this.schedule?.phase === "running") {
      throw new Error("Đã có lịch cập nhật.");
    }
    await this.save({
      dueAt: Date.now() + 4 * 24 * 60 * 60 * 1000,
      phase: "scheduled",
      message: "Đã hẹn cập nhật khách hàng.",
      targetUrl: targetUrl.trim(),
    });
    return this.status();
  }

  async cancel() {
    await this.initialize();
    if (this.schedule?.phase !== "scheduled") throw new Error("Không có lịch đang chờ để hủy.");
    await this.save({ ...this.schedule, phase: "cancelled", message: "Đã hủy lịch cập nhật." });
    return this.status();
  }

  async runIfDue(backup: CustomerBackupJob) {
    await this.initialize();
    const schedule = this.schedule;
    if (!schedule || schedule.phase !== "scheduled" || schedule.dueAt > Date.now()) return;

    await this.save({ ...schedule, phase: "running", message: "Đang chạy cập nhật theo lịch." });
    let result: CustomerUpdateSchedule;
    try {
      const status = await backup.runScheduledUpdate(schedule.targetUrl);
      const successful = status.phase === "completed" && !status.issues && !status.updateIssues;
      result = {
        dueAt: schedule.dueAt,
        phase: successful ? "completed" : "failed",
        message: successful ? "Cập nhật khách hàng theo lịch đã thành công." : status.message,
      };
    } catch (error) {
      result = {
        dueAt: schedule.dueAt,
        phase: "failed",
        message: error instanceof Error ? error.message : "Cập nhật theo lịch không thành công.",
      };
    }
    await this.save({ ...schedule, ...result });
  }
}
