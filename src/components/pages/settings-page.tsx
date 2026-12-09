import { Chrome, Save, Settings2, Terminal } from "lucide-react";
import { useState } from "react";

import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

const windowsInstallCommand = String.raw`& {
  $ErrorActionPreference = 'Stop';
  $d = Join-Path $env:LOCALAPPDATA 'HungAnhAgent';
  New-Item -ItemType Directory -Path $d -Force | Out-Null;
  $project = Join-Path $d 'agent-main';
  $sourceReady = Join-Path $d 'source-ready';
  $installReady = Join-Path $d 'install-ready';
  $cachedNode = Get-ChildItem -LiteralPath $d -Directory -Filter 'node-v22*-win-*' | Where-Object { (Test-Path (Join-Path $_.FullName 'node.exe')) -and (Test-Path (Join-Path $_.FullName 'npm.cmd')) } | Select-Object -First 1;
  if ($cachedNode) { $env:Path = "$($cachedNode.FullName);$env:Path" };
  if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'Can Windows 64-bit.' };
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' };
    Write-Host 'Dang tai Node.js portable...';
    $base = 'https://nodejs.org/download/release/latest-v22.x';
    $manifest = (Invoke-WebRequest -UseBasicParsing "$base/SHASUMS256.txt").Content;
    $entry = [regex]::Match($manifest, "(?m)^([a-f0-9]{64})\s+(node-v22\.[0-9.]+-win-$arch\.zip)\r?$");
    if (-not $entry.Success) { throw 'Khong tim thay ban Node.js cho may nay.' };
    $filename = $entry.Groups[2].Value;
    $nodeZip = Join-Path $d $filename;
    Invoke-WebRequest -UseBasicParsing "$base/$filename" -OutFile $nodeZip;
    if ((Get-FileHash -LiteralPath $nodeZip -Algorithm SHA256).Hash -ne $entry.Groups[1].Value) {
      throw 'Khong the xac minh tep Node.js vua tai.';
    };
    Expand-Archive -LiteralPath $nodeZip -DestinationPath $d -Force;
    $nodeDir = Join-Path $d ([IO.Path]::GetFileNameWithoutExtension($filename));
    $env:Path = "$nodeDir;$env:Path";
  };
  if (-not (Test-Path -LiteralPath $sourceReady) -or -not (Test-Path (Join-Path $project 'bun.lock'))) {
    Write-Host 'Dang tai HungAnh Agent...';
    $zip = Join-Path $d 'agent.zip';
    Invoke-WebRequest -UseBasicParsing 'https://github.com/hunganhglobal99-blip/agent/archive/refs/heads/main.zip' -OutFile $zip;
    Expand-Archive -LiteralPath $zip -DestinationPath $d -Force;
    New-Item -ItemType File -Path $sourceReady -Force | Out-Null;
    if (Test-Path -LiteralPath $installReady) { Remove-Item -LiteralPath $installReady };
  };
  if (-not (Test-Path -LiteralPath $installReady) -or -not (Test-Path (Join-Path $project 'node_modules/.bin/vite.cmd'))) {
    $bunDir = Join-Path $d 'bun';
    $bun = Join-Path $bunDir 'bun.cmd';
    if (-not (Test-Path -LiteralPath $bun)) {
      Write-Host 'Dang tai Bun...';
      npm.cmd install --global --prefix $bunDir bun;
      if ($LASTEXITCODE -ne 0) { throw 'Khong cai duoc Bun.' };
    };
    Write-Host 'Dang cai thu vien theo bun.lock...';
    Set-Location -LiteralPath $project;
    & $bun install --frozen-lockfile;
    if ($LASTEXITCODE -ne 0) { throw 'Khong cai duoc thu vien HungAnh Agent.' };
    New-Item -ItemType File -Path $installReady -Force | Out-Null;
  };
  Write-Host 'Dang mo Cai dat HungAnh Agent. Giu cua so may chu moi mo de tiep tuc su dung.';
  Start-Process -FilePath $env:ComSpec -WorkingDirectory $project -ArgumentList '/k npm.cmd run dev -- --host 127.0.0.1 --open /settings';
}`.replace(/\s*\n\s*/g, " ");

const numberSettings = [
  { key: "websiteWaitSeconds", label: "Thời gian chờ website", suffix: "giây", min: 5, max: 180 },
  { key: "dropdownWaitSeconds", label: "Thời gian chờ dropdown", suffix: "giây", min: 3, max: 90 },
  { key: "saveWaitSeconds", label: "Thời gian chờ lưu", suffix: "giây", min: 5, max: 180 },
  { key: "retryCount", label: "Số lần thử lại", suffix: "lần", min: 0, max: 5 },
] as const;

export function SettingsPage() {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle");
  const {
    settings,
    updateSettings,
    chromeStatus,
    chromeBusy,
    chromeStatusError,
    chromeActionError,
    chromeActionMessage,
    openChrome,
    disconnectChrome,
  } = useWorkspace();
  const chromeFeedback = chromeActionError || chromeActionMessage || chromeStatusError;

  async function copyPowerShellCommand() {
    try {
      await navigator.clipboard.writeText(windowsInstallCommand);
      setCopyState("copied");
    } catch {
      setCopyState("manual");
    }
  }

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
            <Button onClick={() => void copyPowerShellCommand()} variant="outline">
              <Terminal aria-hidden="true" />
              Sao chép lệnh cài và chạy Windows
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
            {!chromeStatus.available
              ? "Chạy lệnh PowerShell rồi dùng tab Cài đặt trên máy này mà lệnh tự mở để đăng nhập Chrome."
              : !settings.targetUrl.trim()
                ? "Dán link AppSheet vào ô Website mục tiêu để bật nút Đăng nhập bằng Chrome."
                : "Đăng nhập trong cửa sổ Chrome vừa mở, sau đó thoát Chrome và bấm Chạy trên Tổng quan."}
          </p>
          {copyState !== "idle" && (
            <div className="space-y-2 px-5 pb-4 text-sm text-muted-foreground md:px-6">
              <p role="status">
                {copyState === "copied"
                  ? "Đã sao chép. Dán vào PowerShell và nhấn Enter. Ứng dụng sẽ tự mở Cài đặt."
                  : "Sao chép lệnh bên dưới, dán vào PowerShell trên Windows rồi nhấn Enter."}
              </p>
              {copyState === "manual" && (
                <textarea
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs"
                  rows={5}
                  aria-label="Lệnh cài và chạy HungAnh Agent bằng PowerShell"
                  readOnly
                  value={windowsInstallCommand}
                  onFocus={(event) => event.currentTarget.select()}
                />
              )}
            </div>
          )}
          {chromeFeedback && (
            <div
              className="border-t border-border px-5 py-3 text-sm text-muted-foreground md:px-6"
              role={
                chromeActionError || (!chromeActionMessage && chromeStatusError)
                  ? "alert"
                  : "status"
              }
            >
              {chromeFeedback}
            </div>
          )}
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
