import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  Settings2,
  UsersRound,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/app-provider";

const navigation = [
  { title: "Tổng quan", path: "/", icon: LayoutDashboard },
  { title: "Nhập liệu Excel", path: "/import", icon: FileSpreadsheet },
  { title: "Danh sách khách hàng", path: "/customers", icon: UsersRound },
  { title: "Nhật ký hoạt động", path: "/activity", icon: Activity },
  { title: "Thu thập thông tin", path: "/reports", icon: ClipboardList },
  { title: "Cài đặt", path: "/settings", icon: Settings2 },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const { fileName, chromeStatus } = useWorkspace();
  const activeTitle = navigation.find((item) => item.path === pathname)?.title ?? "Tổng quan";

  return (
    <div className="min-h-screen bg-background text-foreground md:flex">
      {mobileMenuOpen && (
        <Button
          aria-label="Đóng menu"
          className="fixed inset-0 z-20 h-full w-full rounded-none bg-foreground/30 p-0 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
          variant="ghost"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-[248px] flex-col border-r border-sidebar-border bg-sidebar transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0 ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}
      >
        <div className="flex h-[76px] items-center gap-3 border-b border-sidebar-border px-5">
          <div className="flex size-10 items-center justify-center rounded-md bg-brand text-sm font-bold text-primary-foreground">
            VF
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-normal">AUTO APPSHEET</p>
            <p className="mt-0.5 text-xs text-muted-foreground">VINFAST DL</p>
          </div>
        </div>

        <div className="px-3 pt-6">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase text-muted-foreground">
            Không gian làm việc
          </p>
          <nav aria-label="Điều hướng chính" className="space-y-1">
            {navigation.map((item) => {
              const active = pathname === item.path;
              const Icon = item.icon;
              return (
                <Button
                  key={item.path}
                  asChild
                  className={`h-10 w-full justify-start gap-3 px-3 text-left ${active ? "font-semibold text-brand" : "text-muted-foreground"}`}
                  onClick={() => setMobileMenuOpen(false)}
                  variant={active ? "secondary" : "ghost"}
                >
                  <Link to={item.path}>
                    <Icon aria-hidden="true" className="size-[18px]" />
                    <span>{item.title}</span>
                  </Link>
                </Button>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto border-t border-sidebar-border p-4">
          <div className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2.5">
            {chromeStatus.connected ? (
              <Wifi aria-hidden="true" className="size-4 text-success" />
            ) : (
              <WifiOff aria-hidden="true" className="size-4 text-warning" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold">
                {chromeStatus.connected ? "Chrome đã kết nối" : "Chrome chưa kết nối"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {chromeStatus.available
                  ? "Điều khiển local sẵn sàng"
                  : "Dịch vụ Chrome local chưa sẵn sàng"}
              </p>
            </div>
          </div>
          <p
            className="mt-3 truncate px-1 text-[11px] text-muted-foreground"
            title={fileName || "Chưa chọn tệp"}
          >
            {fileName || "Chưa chọn tệp Excel"}
          </p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex min-h-[76px] items-center justify-between gap-4 border-b border-border bg-background/95 px-4 backdrop-blur md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              aria-label="Mở menu"
              className="md:hidden"
              onClick={() => setMobileMenuOpen(true)}
              size="icon"
              variant="ghost"
            >
              <Menu aria-hidden="true" />
            </Button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{activeTitle}</p>
              <p className="mt-0.5 hidden truncate text-xs text-muted-foreground sm:block">
                VINFAST DL / AUTO APPSHEET
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
              <span
                className={`size-2 rounded-full ${chromeStatus.connected ? "bg-success" : "bg-warning"}`}
              />
              {chromeStatus.connected ? "Chrome đã kết nối" : "Chrome chưa kết nối"}
            </div>
            <div className="hidden h-5 w-px bg-border sm:block" />
            <span className="text-xs text-muted-foreground">v0.1.0</span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1480px] px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
