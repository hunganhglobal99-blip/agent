import { Download, Lock, Play, Square } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  cancelCustomerUpdateSchedule,
  getBackupStatus,
  getCustomerUpdateSchedule,
  getCustomerBackup,
  retryCustomerBackupDelivery,
  scheduleCustomerUpdate,
  startCustomerBackup,
  startCustomerUpdate,
  stopCustomerBackup,
} from "@/services/customer-backup-client";
import { downloadCustomerBackup } from "@/services/customer-backup-workbook";
import type { BackupStatus, CustomerUpdateSchedule } from "@/types/customer-backup";

export function CollectCustomerInfoPage() {
  const { settings, chromeStatus } = useWorkspace();
  const [showBackupTools, setShowBackupTools] = useState(false);
  const [password, setPassword] = useState<string>();
  const [passwordInput, setPasswordInput] = useState("");
  const [advancedError, setAdvancedError] = useState("");
  const [reportUrl, setReportUrl] = useState<string>();
  const [status, setStatus] = useState<BackupStatus>();
  const [schedule, setSchedule] = useState<CustomerUpdateSchedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = reportUrl ?? settings.targetUrl;
  const running = status?.phase === "running" || status?.phase === "stopping";
  const updating = Boolean(status?.updating);
  const progress = updating
    ? (status?.progressPercent ?? (status?.phase === "completed" ? 100 : 0))
    : 0;
  const sending = status?.delivery === "sending";
  const resumable =
    status?.phase === "stopped" || status?.phase === "failed" || Boolean(status?.issues);

  useEffect(() => {
    if (import.meta.env.DEV) {
      const hostname = window.location.hostname;
      setShowBackupTools(
        hostname === "localhost" ||
          /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(hostname) ||
          hostname === "[::1]",
      );
    }
  }, []);

  useEffect(() => {
    if (!showBackupTools || busy) return;
    let mounted = true;
    let timer: number;
    async function refresh() {
      try {
        const next = await getBackupStatus(password);
        if (mounted) setStatus(next);
        const nextSchedule = await getCustomerUpdateSchedule();
        if (mounted) setSchedule(nextSchedule);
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
  }, [busy, password, showBackupTools]);

  async function action(run: () => Promise<void>, setActionError = setError) {
    setBusy(true);
    setActionError("");
    try {
      await run();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Không thực hiện được thao tác.");
    } finally {
      setBusy(false);
    }
  }

  function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!showBackupTools || running || sending || busy || !settings.targetUrl.trim()) return;
    void action(async () => setStatus(await startCustomerUpdate(settings.targetUrl)));
  }

  function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !passwordInput) return;
    void action(async () => {
      setStatus(await getBackupStatus(passwordInput));
      setPassword(passwordInput);
      setPasswordInput("");
    }, setAdvancedError);
  }

  function lock() {
    setPassword(undefined);
    setAdvancedError("");
    if (!updating) setStatus(undefined);
  }

  return (
    <AppShell>
      <section className="space-y-5">
        <h1 className="text-3xl font-bold">Cập nhật khách hàng</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Ứng dụng bấm nút Báo cáo trong AppSheet để mở danh sách khách hàng cần cập nhật.
        </p>
        <form
          onSubmit={update}
          className="max-w-3xl space-y-4 rounded-lg border border-border bg-card p-5"
        >
          <div className="flex flex-wrap items-center gap-2">
            {running && updating ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy || status?.phase === "stopping"}
                onClick={() => void action(async () => setStatus(await stopCustomerBackup()))}
              >
                <Square aria-hidden="true" /> Dừng cập nhật
              </Button>
            ) : (
              <Button
                type="submit"
                variant="outline"
                disabled={
                  !showBackupTools || busy || running || sending || !settings.targetUrl.trim()
                }
              >
                {resumable && updating ? "Tiếp tục cập nhật" : "Cập nhật khách hàng"}
              </Button>
            )}
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span>Tiến độ cập nhật</span>
              <span className="tabular-nums">{progress}%</span>
            </div>
            <Progress aria-label="Tiến độ cập nhật khách hàng" value={progress} />
          </div>
          {!showBackupTools && (
            <p className="text-sm text-muted-foreground">
              Mở ứng dụng qua localhost để chạy cập nhật bằng Chrome trên máy.
            </p>
          )}
          {showBackupTools && !settings.targetUrl.trim() && (
            <p className="text-sm text-muted-foreground">
              Lưu địa chỉ AppSheet trong Cài đặt để bật nút cập nhật.
            </p>
          )}
          {chromeStatus.profileInUse && (
            <p className="text-sm text-muted-foreground">
              Sau khi đăng nhập AppSheet, thoát Chrome dùng để đăng nhập.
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
        {showBackupTools && (
          <section className="max-w-3xl space-y-3 rounded-lg border border-border bg-card p-5">
            <h2 className="font-semibold">Lịch cập nhật tự động</h2>
            <p className="text-sm text-muted-foreground">
              Chạy một lần sau 4 ngày. Đến giờ, máy cần đang bật, dịch vụ localhost đang chạy và
              phiên AppSheet còn hiệu lực. Nếu dịch vụ đang tắt, lịch sẽ chạy khi dịch vụ hoạt động
              lại.
            </p>
            {schedule && (
              <p role="status" className="text-sm">
                {schedule.message}{" "}
                {schedule.phase === "scheduled" &&
                  new Intl.DateTimeFormat("vi-VN", {
                    dateStyle: "short",
                    timeStyle: "short",
                    timeZone: "Asia/Ho_Chi_Minh",
                  }).format(schedule.dueAt)}
              </p>
            )}
            {schedule?.phase === "scheduled" ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void action(async () => setSchedule(await cancelCustomerUpdateSchedule()))
                }
              >
                Hủy lịch
              </Button>
            ) : (
              <Button
                variant="outline"
                disabled={busy || schedule?.phase === "running" || !settings.targetUrl.trim()}
                onClick={() =>
                  void action(async () =>
                    setSchedule(await scheduleCustomerUpdate(settings.targetUrl)),
                  )
                }
              >
                Hẹn cập nhật sau 4 ngày
              </Button>
            )}
          </section>
        )}
        {status && (updating || password !== undefined) && status.phase !== "idle" && (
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
            {sending && <p>Đang gửi Excel…</p>}
            {status.deliveryMessage && <p>{status.deliveryMessage}</p>}
            {showBackupTools &&
              updating &&
              status.phase === "completed" &&
              status.delivery === "failed" && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void action(async () => setStatus(await retryCustomerBackupDelivery()))
                  }
                >
                  Gửi lại Excel
                </Button>
              )}
          </section>
        )}
        {showBackupTools && (
          <details className="max-w-3xl rounded-lg border border-border bg-card p-5">
            <summary className="cursor-pointer text-sm font-semibold">Tính Năng Nâng cao.</summary>
            {password === undefined ? (
              <form onSubmit={unlock} className="mt-4 flex flex-wrap items-end gap-3">
                <label className="block w-full max-w-xs space-y-2 text-sm font-medium">
                  <span>Vui lòng nhập mã hoá bậc 2 để sử dụng tính năng.</span>
                  <Input
                    required
                    type="password"
                    autoComplete="off"
                    value={passwordInput}
                    onChange={(event) => setPasswordInput(event.target.value)}
                  />
                </label>
                <Button type="submit" disabled={busy || !passwordInput}>
                  Mở khóa
                </Button>
              </form>
            ) : (
              <div className="mt-4">
                <label className="block space-y-2 text-sm font-medium">
                  <span>Link Báo cáo AppSheet</span>
                  <Input
                    type="url"
                    value={target}
                    onChange={(event) => setReportUrl(event.target.value)}
                    disabled={busy || running}
                    placeholder="https://www.appsheet.com/start/…"
                  />
                </label>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {running && !updating ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || status?.phase === "stopping"}
                      onClick={() =>
                        void action(
                          async () => setStatus(await stopCustomerBackup(password)),
                          setAdvancedError,
                        )
                      }
                    >
                      <Square aria-hidden="true" /> Dừng thu thập
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      disabled={busy || running || sending || !target.trim()}
                      onClick={() =>
                        void action(
                          async () => setStatus(await startCustomerBackup(target, password)),
                          setAdvancedError,
                        )
                      }
                    >
                      <Play aria-hidden="true" />
                      {resumable && !updating ? "Tiếp tục thu thập" : "Bắt đầu thu thập"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || !(status?.collected || status?.issues)}
                    onClick={() =>
                      void action(
                        async () => downloadCustomerBackup(await getCustomerBackup(password)),
                        setAdvancedError,
                      )
                    }
                  >
                    <Download aria-hidden="true" /> Xuất Excel
                  </Button>
                  <Button type="button" variant="ghost" disabled={busy} onClick={lock}>
                    <Lock aria-hidden="true" /> Khóa
                  </Button>
                </div>
              </div>
            )}
            {advancedError && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {advancedError}
              </p>
            )}
          </details>
        )}
      </section>
    </AppShell>
  );
}
