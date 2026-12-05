import { Chrome, Save, Settings2 } from "lucide-react";
import { useState } from "react";

import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

const numberSettings = [
  { key: "websiteWaitSeconds", label: "Thời gian chờ website", suffix: "giây", min: 5, max: 180 },
  { key: "dropdownWaitSeconds", label: "Thời gian chờ dropdown", suffix: "giây", min: 3, max: 90 },
  { key: "saveWaitSeconds", label: "Thời gian chờ lưu", suffix: "giây", min: 5, max: 180 },
  { key: "retryCount", label: "Số lần thử lại", suffix: "lần", min: 0, max: 5 },
] as const;

export function SettingsPage() {
  const [checkingSession, setCheckingSession] = useState(false);
  const {
    settings,
    updateSettings,
    chromeStatus,
    chromeBusy,
    chromeStatusError,
    chromeActionError,
    chromeActionMessage,
    openChrome,
    checkChrome,
    disconnectChrome,
  } = useWorkspace();
  const chromeStatusMessage =
    chromeActionMessage ||
    chromeStatusError ||
    chromeStatus.pageDiagnosticError ||
    (chromeStatus.connected
      ? chromeStatus.appSheetAuthState === "login-required"
        ? "Hãy chọn Đăng nhập bằng Chrome để khôi phục phiên AppSheet."
        : chromeStatus.appSheetAuthState === "authenticated"
          ? "Đã nhận diện dấu hiệu giao diện AppSheet trong tab Playwright điều khiển."
          : chromeStatus.appSurfaceDetected
            ? "DOM có form khách hàng AppSheet; danh tính tài khoản chưa được xác nhận."
            : chromeStatus.targetLoaded
              ? "Website mục tiêu đã tải, nhưng chưa nhận diện được trạng thái AppSheet."
              : "Chrome kết nối; website mục tiêu chưa tải hoặc đang ở tab khác."
      : chromeStatus.available
        ? chromeStatus.profileInUse
          ? "Chrome đang dùng profile AUTO APPSHEET."
          : chromeStatus.appSheetAuthState === "login-required"
            ? "Chọn Đăng nhập bằng Chrome để khôi phục phiên AppSheet."
            : "Chrome chưa được mở."
        : "Mở ứng dụng qua địa chỉ localhost để kết nối AppSheet.");

  return (
    <AppShell>
      <div className="space-y-6">
        <section>
          <p className="text-xs font-semibold uppercase text-brand">CẤU HÌNH ỨNG DỤNG</p>
          <h1 className="mt-2 text-3xl font-bold">Cài đặt</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Các cấu hình được lưu trên thiết bị này. Điều khiển Chrome chỉ khả dụng khi ứng dụng
            chạy local.
          </p>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <Settings2 aria-hidden="true" className="size-5 text-brand" />
            <div>
              <h2 className="text-base font-semibold">Trình duyệt và website</h2>
            </div>
          </div>
          <div className="grid gap-5 p-5 md:p-6">
            <label className="space-y-2 text-sm font-medium md:col-span-2">
              <span>Website mục tiêu</span>
              <Input
                onChange={(event) => updateSettings({ targetUrl: event.target.value })}
                placeholder="https://www.appsheet.com/start/…"
                value={settings.targetUrl}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4 md:px-6">
            <Button
              disabled={!chromeStatus.available || !settings.targetUrl.trim() || chromeBusy}
              onClick={() => void openChrome({ targetUrl: settings.targetUrl })}
            >
              <Chrome aria-hidden="true" />
              Đăng nhập bằng Chrome
            </Button>
            <Button
              disabled={chromeBusy || checkingSession}
              onClick={async () => {
                setCheckingSession(true);
                try {
                  await checkChrome();
                } finally {
                  setCheckingSession(false);
                }
              }}
              variant="outline"
            >
              {checkingSession ? "Đang kiểm tra phiên AppSheet…" : "Kiểm tra phiên AppSheet"}
            </Button>
            <Button
              disabled={!chromeStatus.connected || chromeBusy}
              onClick={() => void disconnectChrome()}
              variant="outline"
            >
              Ngắt kết nối
            </Button>
          </div>
          <p className="px-5 pb-4 text-sm text-muted-foreground md:px-6">
            Đăng nhập trong cửa sổ Chrome vừa mở, sau đó thoát Chrome (⌘Q trên macOS) và bấm Chạy
            trên Tổng quan.
          </p>
          <div
            aria-live="polite"
            className="border-t border-border px-5 py-3 text-sm text-muted-foreground md:px-6"
            role={
              !checkingSession && (chromeActionError || (!chromeActionMessage && chromeStatusError))
                ? "alert"
                : "status"
            }
          >
            {checkingSession
              ? "Đang kiểm tra kết nối và quyền truy cập AppSheet…"
              : chromeActionError || chromeStatusMessage}
          </div>
          <dl className="grid gap-3 border-t border-border px-5 py-4 text-sm sm:grid-cols-2 md:px-6">
            {[
              [
                "Chrome đã chạy",
                chromeStatus.connected || chromeStatus.manualChromeRunning ? "Có" : "UNKNOWN",
              ],
              ["Kết nối với Chrome", chromeStatus.connected ? "Đã kết nối" : "Chưa kết nối"],
              ["AppSheet đã mở", chromeStatus.targetLoaded ? "Đã mở" : "UNKNOWN"],
              [
                "Phiên đăng nhập",
                chromeStatus.appSheetAuthState === "login-required" ? "Cần đăng nhập" : "UNKNOWN",
              ],
              [
                "Quyền truy cập ứng dụng",
                chromeStatus.appSheetAuthState === "authenticated" ? "Đã xác minh" : "UNKNOWN",
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="font-medium">{label}</dt>
                <dd className="mt-1 text-muted-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <Save aria-hidden="true" className="size-5 text-brand" />
            <div>
              <h2 className="text-base font-semibold">Thời gian chờ và lưu phiên</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Giá trị mặc định an toàn được đặt sẵn.
              </p>
            </div>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4 md:p-6">
            {numberSettings.map((item) => (
              <label key={item.key} className="space-y-2 text-sm font-medium">
                <span>{item.label}</span>
                <div className="flex items-center gap-2">
                  <Input
                    className="tabular-nums"
                    max={item.max}
                    min={item.min}
                    onChange={(event) => {
                      const nextValue = Number(event.target.value);
                      if (Number.isFinite(nextValue))
                        updateSettings({
                          [item.key]: Math.min(item.max, Math.max(item.min, nextValue)),
                        });
                    }}
                    type="number"
                    value={settings[item.key]}
                  />
                  <span className="w-12 shrink-0 text-xs text-muted-foreground">{item.suffix}</span>
                </div>
              </label>
            ))}
          </div>
          <div className="divide-y divide-border border-t border-border">
            <div className="flex items-center justify-between gap-4 px-5 py-4 md:px-6">
              <div>
                <p className="text-sm font-medium">Tự lưu checkpoint</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Giữ dữ liệu tệp và cài đặt trong trình duyệt hiện tại.
                </p>
              </div>
              <Switch
                aria-label="Tự lưu checkpoint"
                checked={settings.autoCheckpoint}
                onCheckedChange={(checked) => updateSettings({ autoCheckpoint: checked })}
              />
            </div>
            <div className="flex items-center justify-between gap-4 px-5 py-4 md:px-6">
              <div>
                <p className="text-sm font-medium">Tự xuất báo cáo khi hoàn thành</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Chỉ hoạt động sau khi tích hợp automation.
                </p>
              </div>
              <Switch
                aria-label="Tự xuất báo cáo khi hoàn thành"
                checked={settings.autoExport}
                onCheckedChange={(checked) => updateSettings({ autoExport: checked })}
              />
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
