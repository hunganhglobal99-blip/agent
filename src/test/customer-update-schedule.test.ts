import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import type { CustomerBackupJob } from "../server/customer-backup";
import { CustomerUpdateScheduler } from "../server/customer-update-schedule";

it("runs a saved schedule once at its due time and retains the completion notification", async () => {
  const directory = await mkdtemp(join(tmpdir(), "customer-update-schedule-"));
  const clock = vi.spyOn(Date, "now");
  try {
    const start = 1_800_000_000_000;
    const dueAt = start + 345_600_000;
    const path = join(directory, "schedule.json");
    const targetUrl = "https://www.appsheet.com/start/example";
    clock.mockReturnValue(start);
    await expect(new CustomerUpdateScheduler(path).create(targetUrl)).resolves.toMatchObject({
      dueAt,
      phase: "scheduled",
    });

    const runScheduledUpdate = vi.fn().mockResolvedValue({
      phase: "completed",
      issues: 0,
      updateIssues: 0,
    });
    const backup = { runScheduledUpdate } as unknown as CustomerBackupJob;
    const scheduler = new CustomerUpdateScheduler(path);
    clock.mockReturnValue(dueAt - 1);
    await scheduler.runIfDue(backup);
    expect(runScheduledUpdate).not.toHaveBeenCalled();

    clock.mockReturnValue(dueAt);
    await scheduler.runIfDue(backup);
    const restarted = new CustomerUpdateScheduler(path);
    await restarted.runIfDue(backup);
    expect(runScheduledUpdate).toHaveBeenCalledExactlyOnceWith(targetUrl);
    await expect(restarted.status()).resolves.toMatchObject({
      phase: "completed",
      message: "Cập nhật khách hàng theo lịch đã thành công.",
    });
  } finally {
    clock.mockRestore();
    await rm(directory, { recursive: true, force: true });
  }
});
