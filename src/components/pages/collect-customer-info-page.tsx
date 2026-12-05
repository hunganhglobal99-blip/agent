import { Download, Play, Square } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getBackupStatus,
  getCustomerBackup,
  startCustomerBackup,
  stopCustomerBackup,
} from "@/services/customer-backup-client";
import { downloadCustomerBackup } from "@/services/customer-backup-workbook";
import type { BackupStatus } from "@/types/customer-backup";

export function CollectCustomerInfoPage() {
  const { settings, chromeStatus } = useWorkspace();
  const [reportUrl, setReportUrl] = useState<string>();
  const [status, setStatus] = useState<BackupStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = reportUrl ?? settings.targetUrl;
  const running = status?.phase === "running" || status?.phase === "stopping";
  const resumable =
    status?.phase === "stopped" || status?.phase === "failed" || Boolean(status?.issues);

  useEffect(() => {
    if (busy) return;
    let mounted = true;
    let timer: number;
    async function refresh() {
      try {
        const next = await getBackupStatus();
        if (mounted) setStatus(next);
      } catch {
        // An explicit action displays the local service error.
      } finally {
        if (mounted) timer = window.setTimeout(() => void refresh(), 1500);
      }
    }
    void refresh();
    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, [busy]);

  async function action(run: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await run();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thực hiện được thao tác.");
    } finally {
      setBusy(false);
    }
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action(async () => setStatus(await startCustomerBackup(target)));
  }

  return (
    <AppShell>
      <section className="space-y-5">
        <h1 className="text-3xl font-bold">Thu thập thông tin</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Sao lưu từng khách trong danh sách Báo cáo mà tài khoản AppSheet của bạn xem được.
        </p>
        <form
          onSubmit={start}
          className="max-w-3xl space-y-4 rounded-lg border border-border bg-card p-5"
        >
          <label className="block space-y-2 text-sm font-medium">
            <span>Link Báo cáo AppSheet</span>
            <Input
              required
              type="url"
              value={target}
              onChange={(event) => setReportUrl(event.target.value)}
              disabled={busy || running}
              placeholder="https://www.appsheet.com/start/…"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {running ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy || status?.phase === "stopping"}
                onClick={() => void action(async () => setStatus(await stopCustomerBackup()))}
              >
                <Square aria-hidden="true" /> Dừng
              </Button>
            ) : (
              <Button type="submit" disabled={busy || !target.trim()}>
                <Play aria-hidden="true" />{" "}
                {resumable && !status?.updating ? "Tiếp tục thu thập" : "Bắt đầu thu thập"}
              </Button>
            )}
            {!running && (
              <Button
                type="button"
                variant="outline"
                disabled={busy || !target.trim()}
                onClick={() =>
                  void action(async () => setStatus(await startCustomerBackup(target, true)))
                }
              >
                {resumable && status?.updating ? "Tiếp tục cập nhật" : "Cập nhật khách hàng"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={busy || !(status?.collected || status?.issues)}
              onClick={() =>
                void action(async () => downloadCustomerBackup(await getCustomerBackup()))
              }
            >
              <Download aria-hidden="true" /> Xuất Excel
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Cập nhật khách hàng sẽ sao lưu rồi bấm Lưu nguyên trạng cho từng khách trong Báo cáo.
          </p>
          {chromeStatus.profileInUse && (
            <p className="text-sm text-muted-foreground">
              Sau khi đăng nhập AppSheet, thoát Chrome dùng để đăng nhập (⌘Q trên macOS).
            </p>
          )}
          <Link to="/settings" className="inline-block text-sm underline">
            Cài đặt đăng nhập Chrome
          </Link>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </form>
        {status && status.phase !== "idle" && (
          <section
            aria-live="polite"
            className="max-w-3xl space-y-2 rounded-lg border border-border bg-card p-5 text-sm"
          >
            <p>{status.message}</p>
            <p className="text-muted-foreground">
              {status.collected.toLocaleString("vi-VN")} khách đã sao lưu ·{" "}
              {status.issues.toLocaleString("vi-VN")} khách cần kiểm tra
            </p>
            {status.updating && (
              <p className="text-muted-foreground">
                {status.updated ?? 0} khách đã xác nhận cập nhật · {status.updateIssues ?? 0} lượt
                Lưu chưa xác nhận
              </p>
            )}
          </section>
        )}
      </section>
    </AppShell>
  );
}
