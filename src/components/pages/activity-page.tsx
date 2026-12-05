import { useMemo, useState } from "react";
import { Activity, Search } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/components/app-provider";
import { StatusTag } from "@/components/status-tag";
import { Input } from "@/components/ui/input";

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

export function ActivityPage() {
  const { activity } = useWorkspace();
  const [status, setStatus] = useState("ALL");
  const [query, setQuery] = useState("");
  const filtered = useMemo(
    () =>
      activity.filter((entry) => {
        const matchesStatus = status === "ALL" || entry.status === status;
        const searchText = `${entry.customerName} ${entry.phone} ${entry.detail}`.toLocaleLowerCase(
          "vi-VN",
        );
        return matchesStatus && searchText.includes(query.trim().toLocaleLowerCase("vi-VN"));
      }),
    [activity, status, query],
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <section>
          <p className="text-xs font-semibold uppercase text-brand">LỊCH SỬ PHIÊN</p>
          <h1 className="mt-2 text-3xl font-bold">Nhật ký hoạt động</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Ghi lại các dòng Excel đã đọc và những lỗi phát hiện được.
          </p>
        </section>
        <section className="rounded-lg border border-border bg-card">
          <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-muted-foreground">
              {filtered.length.toLocaleString("vi-VN")} bản ghi hiển thị · lưu cục bộ
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative w-full sm:w-64">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  aria-label="Tìm trong nhật ký"
                  className="pl-9"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Tìm nội dung…"
                  value={query}
                />
              </div>
              <select
                aria-label="Lọc nhật ký"
                className="h-9 min-w-[170px] rounded-md border border-input bg-background px-3 text-sm"
                onChange={(event) => setStatus(event.target.value)}
                value={status}
              >
                <option value="ALL">Tất cả</option>
                <option value="SUCCESS">Thành công</option>
                <option value="DUPLICATE">Trùng</option>
                <option value="FAILED">Thất bại</option>
                <option value="SKIPPED">Bỏ qua</option>
                <option value="UNKNOWN">Chưa xác định</option>
                <option value="PENDING">Đang chờ</option>
              </select>
            </div>
          </div>
          {filtered.length ? (
            <div className="app-scrollbar overflow-x-auto">
              <table className="w-full min-w-[840px] text-left text-sm">
                <thead className="bg-muted/70 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Thời gian</th>
                    <th className="px-4 py-3 font-medium">Khách hàng</th>
                    <th className="px-4 py-3 font-medium">SĐT</th>
                    <th className="px-4 py-3 font-medium">Trạng thái</th>
                    <th className="px-4 py-3 font-medium">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-muted-foreground">
                        {formatTimestamp(entry.timestamp)}
                      </td>
                      <td className="px-4 py-3 font-medium">{entry.customerName}</td>
                      <td className="px-4 py-3 font-mono text-xs">{entry.phone}</td>
                      <td className="px-4 py-3">
                        <StatusTag status={entry.status} />
                      </td>
                      <td className="max-w-[360px] px-4 py-3 text-xs text-muted-foreground">
                        {entry.detail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-5 py-14 text-center">
              <Activity aria-hidden="true" className="mx-auto size-7 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">Chưa có nhật ký hoạt động</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Hoạt động sẽ xuất hiện sau khi đọc hoặc kiểm tra tệp Excel.
              </p>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
