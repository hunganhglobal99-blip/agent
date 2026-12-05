import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileSpreadsheet,
  Pause,
  Play,
  Radio,
  SkipForward,
  Square,
  UsersRound,
  XCircle,
} from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/components/app-provider";
import { StatusTag } from "@/components/status-tag";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  getAutomationStatus,
  pauseAutomation,
  resumeAutomation,
  startAutomation,
  stopAutomation,
} from "@/services/automation-client";
import { downloadCustomerReport } from "@/services/report-service";
import type { AutomationSnapshot } from "@/types/automation";
import type { CustomerStatus } from "@/types/customer";

const EMPTY_AUTOMATION: AutomationSnapshot = {
  phase: "idle",
  total: 0,
  processed: 0,
  currentRecordId: "",
  message: "Automation Engine chưa chạy.",
  results: [],
};

function countStatus(records: { status: CustomerStatus }[], status: CustomerStatus): number {
  return records.filter((record) => record.status === status).length;
}

function formatTime(value: string): string {
  if (!value) return "Chưa có phiên";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function OverviewPage() {
  const {
    records,
    activity,
    fileName,
    lastImportAt,
    settings,
    chromeStatus,
    chromeStatusError,
    chromeBusy,
    syncAutomationResults,
  } = useWorkspace();
  const [automation, setAutomation] = useState(EMPTY_AUTOMATION);
  const [automationError, setAutomationError] = useState("");
  const [automationBusy, setAutomationBusy] = useState(false);
  const pendingCount = useMemo(
    () => records.filter((record) => record.status === "PENDING").length,
    [records],
  );
  const active = ["running", "paused", "stopping"].includes(automation.phase);
  const canOperate = !automationBusy && !chromeBusy;

  useEffect(() => {
    let activeEffect = true;
    const refresh = async () => {
      try {
        const status = await getAutomationStatus();
        if (!activeEffect) return;
        setAutomation(status);
        syncAutomationResults(status.results);
      } catch (error) {
        if (activeEffect && !active) {
          setAutomationError(
            error instanceof Error ? error.message : "Không đọc được trạng thái automation.",
          );
        }
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 1200);
    return () => {
      activeEffect = false;
      window.clearInterval(interval);
    };
  }, [active, syncAutomationResults]);

  async function runAction(action: () => Promise<AutomationSnapshot>) {
    setAutomationBusy(true);
    setAutomationError("");
    try {
      setAutomation(await action());
    } catch (error) {
      setAutomationError(
        error instanceof Error ? error.message : "Không thể điều khiển Automation Engine.",
      );
    } finally {
      setAutomationBusy(false);
    }
  }

  function startRun() {
    if (!settings.targetUrl.trim()) {
      setAutomationError("Hãy nhập link AppSheet trong Cài đặt.");
      return;
    }
    if (chromeStatus.appSheetAuthState === "login-required") {
      setAutomationError(
        "Phiên AppSheet cần đăng nhập lại. Chọn Đăng nhập bằng Chrome trong Cài đặt.",
      );
      return;
    }
    void runAction(() => startAutomation(records, settings));
  }

  const progressValue =
    automation.total > 0 ? Math.min(100, (automation.processed / automation.total) * 100) : 0;
  const runResults = automation.results;
  const runSuccess = countStatus(runResults, "SUCCESS");
  const runDuplicates = countStatus(runResults, "DUPLICATE");
  const runFailures = countStatus(runResults, "FAILED");
  const runSkipped = countStatus(runResults, "SKIPPED");
  const runUnknown = countStatus(runResults, "UNKNOWN");
  const currentRecord = records.find((record) => record.id === automation.currentRecordId);

  const stats = [
    {
      title: "Tổng khách hàng",
      value: records.length,
      icon: UsersRound,
      tone: "text-foreground",
      status: undefined,
    },
    {
      title: "Đã nhập thành công",
      value: countStatus(records, "SUCCESS"),
      icon: CheckCircle2,
      tone: "text-success",
      status: "SUCCESS" as const,
    },
    {
      title: "Khách hàng trùng",
      value: countStatus(records, "DUPLICATE"),
      icon: AlertTriangle,
      tone: "text-warning",
      status: "DUPLICATE" as const,
    },
    {
      title: "Khách hàng thất bại",
      value: countStatus(records, "FAILED"),
      icon: XCircle,
      tone: "text-danger",
      status: "FAILED" as const,
    },
    {
      title: "Bị bỏ qua",
      value: countStatus(records, "SKIPPED"),
      icon: SkipForward,
      tone: "text-muted-foreground",
      status: "SKIPPED" as const,
    },
    {
      title: "Khách hàng đang chờ",
      value: countStatus(records, "PENDING"),
      icon: Clock3,
      tone: "text-info",
      status: "PENDING" as const,
    },
    {
      title: "Chưa xác định",
      value: countStatus(records, "UNKNOWN"),
      icon: Radio,
      tone: "text-muted-foreground",
      status: "UNKNOWN" as const,
    },
  ];

  return (
    <AppShell>
      <div className="space-y-7">
        <section className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-semibold uppercase text-brand">
              VINFAST DL · VẬN HÀNH NỘI BỘ
            </p>
            <h1 className="mt-2 text-3xl font-bold">Tổng quan</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Theo dõi dữ liệu khách hàng và trạng thái phiên nhập liệu Excel.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/import">
                <FileSpreadsheet aria-hidden="true" /> Nhập file Excel
              </Link>
            </Button>
            {!active ? (
              <>
                <Button
                  disabled={!canOperate || pendingCount === 0}
                  onClick={startRun}
                  title={
                    pendingCount === 0
                      ? "Không có dòng đang chờ xử lý. Hãy chọn và kiểm tra một tệp Excel."
                      : undefined
                  }
                >
                  <Play aria-hidden="true" /> {automationBusy ? "Đang kết nối…" : "Chạy"}
                </Button>
              </>
            ) : (
              <>
                {automation.phase === "running" && (
                  <Button
                    disabled={automationBusy}
                    onClick={() => void runAction(pauseAutomation)}
                    variant="outline"
                  >
                    <Pause aria-hidden="true" /> Tạm dừng
                  </Button>
                )}
                {automation.phase === "paused" && (
                  <Button
                    disabled={automationBusy}
                    onClick={() => void runAction(resumeAutomation)}
                  >
                    <Play aria-hidden="true" /> Tiếp tục
                  </Button>
                )}
                <Button
                  disabled={automationBusy || automation.phase === "stopping"}
                  onClick={() => void runAction(stopAutomation)}
                  variant="destructive"
                >
                  <Square aria-hidden="true" /> Dừng
                </Button>
              </>
            )}
            {automation.phase === "paused" && (
              <span className="sr-only">Automation đã tạm dừng</span>
            )}
            {automation.phase === "stopping" && (
              <span className="text-sm text-muted-foreground">Đang dừng an toàn…</span>
            )}
            {automation.phase === "completed" && (
              <span className={runUnknown ? "text-sm text-warning" : "text-sm text-success"}>
                {runUnknown
                  ? `${runUnknown} dòng chưa có xác nhận lưu từ AppSheet.`
                  : "Đã xử lý hết hàng chờ."}
              </span>
            )}
            {automation.phase === "stopped" && (
              <span className="text-sm text-muted-foreground">Đã dừng phiên xử lý.</span>
            )}
            {automation.phase === "failed" && (
              <span className="text-sm text-danger">Automation Engine gặp lỗi.</span>
            )}
            {automationError && (
              <p className="basis-full text-right text-sm text-danger" role="alert">
                {automationError}{" "}
                {(!settings.targetUrl.trim() ||
                  chromeStatus.appSheetAuthState === "login-required") && (
                  <Link to="/settings" className="underline">
                    Mở Cài đặt
                  </Link>
                )}
              </p>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className={chromeStatus.automationReady ? "text-success" : "text-warning"}>
              {chromeStatus.automationReady ? (
                "Chrome, AppSheet và thao tác mở form đã sẵn sàng."
              ) : chromeStatus.appSheetAuthState === "login-required" ? (
                <Link to="/settings" className="underline">
                  Phiên AppSheet đã yêu cầu đăng nhập lại. Mở Cài đặt để đăng nhập bằng Chrome
                  thường.
                </Link>
              ) : chromeStatus.profileInUse ? (
                "Chrome đăng nhập vẫn đang chạy. Hãy thoát Chrome dùng để đăng nhập (⌘Q trên macOS), rồi bấm Chạy."
              ) : chromeStatus.customerFormOpen ? (
                "Hãy đóng form khách hàng trong AppSheet, rồi bấm Chạy."
              ) : chromeStatus.connected ? (
                "Đang chờ nút Thêm khách hàng mới trên AppSheet."
              ) : (
                "Bấm Chạy để mở AppSheet bằng phiên đã lưu."
              )}
            </p>
            {!active && pendingCount === 0 ? (
              <p className="text-warning">
                Chưa có dòng Excel chờ xử lý.{" "}
                <Link to="/import" className="underline">
                  Nhập và kiểm tra tệp Excel
                </Link>{" "}
                để bật nút Chạy.
              </p>
            ) : (
              <p className="text-muted-foreground">{pendingCount} dòng chờ xử lý</p>
            )}
          </div>
        </section>

        <section
          aria-label="Thống kê khách hàng"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        >
          {stats.map((item) => {
            const Icon = item.icon;
            const followUpStatus =
              item.status === "SKIPPED" || item.status === "UNKNOWN" ? item.status : undefined;
            const reasons = new Map<string, number>();
            if (followUpStatus) {
              for (const record of records) {
                if (record.status !== followUpStatus) continue;
                const reason = record.error || "Chưa ghi lý do.";
                reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
              }
            }
            return (
              <div key={item.title} className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">{item.title}</p>
                  <Icon aria-hidden="true" className={`size-[18px] ${item.tone}`} />
                </div>
                <p className="mt-4 text-3xl font-semibold tabular-nums">
                  {item.value.toLocaleString("vi-VN")}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {item.status && <StatusTag status={item.status} />}
                  <Button
                    disabled={item.value === 0}
                    onClick={() => downloadCustomerReport(records, item.status)}
                    size="sm"
                    variant="outline"
                    aria-label={`Xuất Excel ${item.title}`}
                  >
                    <FileSpreadsheet aria-hidden="true" /> Xuất Excel
                  </Button>
                </div>
                {followUpStatus && item.value > 0 && (
                  <div className="mt-3">
                    <details className="text-xs text-muted-foreground">
                      <summary className="cursor-pointer">Xem lý do</summary>
                      <ul className="mt-2 space-y-1">
                        {Array.from(reasons, ([reason, count]) => (
                          <li key={reason}>
                            {count} dòng · {reason}
                          </li>
                        ))}
                      </ul>
                      {followUpStatus === "UNKNOWN" && (
                        <p className="mt-2">
                          Đối chiếu mã khách hàng trên AppSheet trước khi nhập lại.
                        </p>
                      )}
                    </details>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
          <div className="rounded-lg border border-border bg-card p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Tiến độ xử lý</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {fileName || "Chưa có tệp trong phiên làm việc"}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs font-medium ${
                  chromeStatus.connected
                    ? "border-success/25 bg-success/10 text-success"
                    : "border-warning/25 bg-warning/10 text-warning"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${chromeStatus.connected ? "bg-success" : "bg-warning"}`}
                />
                {chromeStatus.connected
                  ? "Chrome đã kết nối"
                  : chromeStatus.profileInUse
                    ? "Profile Chrome đang bận"
                    : "Chưa kết nối"}
              </span>
            </div>
            <div className="mt-7 flex items-end justify-between gap-3">
              <div>
                <p className="text-3xl font-semibold tabular-nums">{Math.round(progressValue)}%</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {automation.message || "Automation chưa chạy"}
                </p>
              </div>
              <p className="text-right text-sm text-muted-foreground">
                {automation.processed} / {automation.total || pendingCount} đã xử lý
              </p>
            </div>
            <Progress aria-label="Tiến độ automation" className="mt-4" value={progressValue} />
            {automation.currentRecordId && (
              <p className="mt-3 text-sm text-info" aria-live="polite">
                Đang xử lý: {currentRecord?.name || `Dòng ${currentRecord?.sourceRow ?? ""}`}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Thành công {runSuccess}</span>
              <span>Trùng {runDuplicates}</span>
              <span>Bỏ qua {runSkipped}</span>
              <span>Thất bại {runFailures}</span>
              <span>Chưa xác định {runUnknown}</span>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
              <span>Phiên gần nhất: {formatTime(lastImportAt)}</span>
              <span>
                {chromeStatus.connected
                  ? chromeStatus.targetLoaded
                    ? chromeStatus.appSheetAuthState === "authenticated"
                      ? "Đã nhận diện giao diện AppSheet"
                      : chromeStatus.appSheetAuthState === "login-required"
                        ? "AppSheet yêu cầu đăng nhập"
                        : chromeStatus.appSurfaceDetected
                          ? "AppSheet UI hoạt động; danh tính đăng nhập chưa xác nhận"
                          : "Website đã tải; chưa nhận diện trạng thái đăng nhập"
                    : "Chrome mở; website mục tiêu chưa được xác nhận"
                  : chromeStatus.profileInUse
                    ? "Profile đang dùng ngoài Playwright"
                    : "Chrome chưa kết nối"}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-5 md:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Kết nối</h2>
                <p className="mt-1 text-sm text-muted-foreground">Trạng thái tích hợp hiện tại</p>
              </div>
              <Radio aria-hidden="true" className="size-5 text-muted-foreground" />
            </div>
            <div className="mt-5 divide-y divide-border">
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-sm">Trình duyệt Chrome</span>
                <span
                  className={
                    chromeStatus.connected
                      ? "text-xs font-medium text-success"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {chromeStatus.connected
                    ? "Playwright đang điều khiển"
                    : chromeStatus.profileInUse
                      ? "Đang dùng ngoài Playwright"
                      : "Chưa kết nối"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-sm">Website mục tiêu</span>
                <span
                  className={
                    chromeStatus.targetLoaded
                      ? "text-xs font-medium text-success"
                      : "text-xs text-muted-foreground"
                  }
                >
                  {chromeStatus.appSheetAuthState === "authenticated"
                    ? "Đã nhận diện AppSheet"
                    : chromeStatus.appSheetAuthState === "login-required"
                      ? "Cần đăng nhập"
                      : chromeStatus.targetLoaded
                        ? chromeStatus.appSurfaceDetected
                          ? "AppSheet UI hoạt động · chưa xác nhận danh tính"
                          : "Đã tải · chưa xác nhận đăng nhập"
                        : "Chưa xác nhận"}
                </span>
              </div>
            </div>
            <p className="mt-3 rounded-md bg-muted px-3 py-2.5 text-xs leading-5 text-muted-foreground">
              {chromeStatusError ||
                chromeStatus.pageDiagnosticError ||
                (chromeStatus.appSheetAuthState === "authenticated"
                  ? "Đã nhận diện giao diện AppSheet."
                  : chromeStatus.appSheetAuthState === "login-required"
                    ? "Vào Cài đặt, chọn Đăng nhập bằng Chrome rồi kiểm tra phiên AppSheet."
                    : chromeStatus.appSurfaceDetected
                      ? "DOM có giao diện AppSheet. Xác nhận đăng nhập thủ công ở mục Tiến độ xử lý trước khi chạy."
                      : "Chrome connected, website loaded và đăng nhập là các trạng thái riêng. Xác nhận đúng ứng dụng và trạng thái đăng nhập thủ công trước khi chạy.")}
            </p>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-base font-semibold">Hoạt động gần đây</h2>
              <p className="mt-1 text-xs text-muted-foreground">Tối đa 6 bản ghi mới nhất</p>
            </div>
            <Button asChild className="gap-2" size="sm" variant="ghost">
              <Link to="/activity">
                Xem nhật ký <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
          {activity.length ? (
            <div className="divide-y divide-border">
              {activity.slice(0, 6).map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{entry.customerName}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{entry.detail}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusTag status={entry.status} />
                    <span className="hidden text-xs text-muted-foreground sm:block">
                      {formatTime(entry.timestamp)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-muted-foreground">Chưa có hoạt động nào được ghi nhận.</p>
              <Button asChild className="mt-3" size="sm" variant="link">
                <Link to="/import">Chọn file Excel để bắt đầu</Link>
              </Button>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
