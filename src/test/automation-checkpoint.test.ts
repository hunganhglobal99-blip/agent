import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { AutomationEngine } from "@/server/automation-engine";
import type { AutomationSnapshot } from "@/types/automation";

function savedSnapshot(): AutomationSnapshot {
  return {
    phase: "running",
    total: 1,
    processed: 0,
    currentRecordId: "synthetic-record-id",
    message: "Running",
    results: [],
  };
}

describe("Automation checkpoint recovery", () => {
  it("marks an interrupted save UNKNOWN and never considers it safe to retry", async () => {
    const directory = await mkdtemp(join(tmpdir(), "auto-appsheet-checkpoint-"));
    const checkpointPath = join(directory, "checkpoint.json");
    try {
      await writeFile(
        checkpointPath,
        JSON.stringify({
          version: 1,
          snapshot: savedSnapshot(),
          saveAttempted: true,
        }),
      );
      const engine = new AutomationEngine(async () => {
        throw new Error("Page should not be requested during recovery.");
      }, checkpointPath);

      await engine.initialize();

      const recovered = engine.getState();
      expect(recovered.phase).toBe("stopped");
      expect(recovered.results).toEqual([
        {
          recordId: "synthetic-record-id",
          status: "UNKNOWN",
          error: "Ứng dụng đóng sau khi gửi Lưu; kết quả chưa xác định và không được tự chạy lại.",
        },
      ]);
      expect(recovered.processed).toBe(1);

      const persisted = JSON.parse(await readFile(checkpointPath, "utf8")) as {
        saveAttempted: boolean;
        snapshot: AutomationSnapshot;
      };
      expect(persisted.saveAttempted).toBe(false);
      expect(persisted.snapshot.results[0]?.status).toBe("UNKNOWN");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("restores an interrupted pre-save run without marking the row successful", async () => {
    const directory = await mkdtemp(join(tmpdir(), "auto-appsheet-checkpoint-"));
    const checkpointPath = join(directory, "checkpoint.json");
    try {
      await writeFile(
        checkpointPath,
        JSON.stringify({
          version: 1,
          snapshot: savedSnapshot(),
          saveAttempted: false,
        }),
      );
      const engine = new AutomationEngine(async () => {
        throw new Error("Page should not be requested during recovery.");
      }, checkpointPath);

      await engine.initialize();

      expect(engine.getState().phase).toBe("stopped");
      expect(engine.getState().results).toEqual([]);
      expect(engine.getState().currentRecordId).toBe("");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
