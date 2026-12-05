import { useMemo, useState } from "react";
import { Search, UsersRound } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/components/app-provider";
import { StatusTag } from "@/components/status-tag";
import { Input } from "@/components/ui/input";
import type { CustomerStatus } from "@/types/customer";

export function CustomersPage() {
  const { records } = useWorkspace();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("vi-VN");
    return records.filter((record) => {
      const matchesStatus = status === "ALL" || record.status === status;
      const matchesQuery =
        !normalized ||
        [record.name, record.phone, record.customerCode, String(record.sourceRow)].some((value) =>
          value.toLocaleLowerCase("vi-VN").includes(normalized),
        );
      return matchesStatus && matchesQuery;
    });
  }, [records, query, status]);

  return (
    <AppShell>
      <div className="space-y-6">
        <section>
          <p className="text-xs font-semibold uppercase text-brand">DỮ LIỆU ĐÃ ĐỌC</p>
          <h1 className="mt-2 text-3xl font-bold">Danh sách khách hàng</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Tra cứu khách hàng và kiểm tra trạng thái từng dòng Excel.
          </p>
        </section>
        <section className="rounded-lg border border-border bg-card">
          <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-muted-foreground">
              {filtered.length.toLocaleString("vi-VN")} / {records.length.toLocaleString("vi-VN")}{" "}
              khách hàng
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative w-full sm:w-72">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  aria-label="Tìm khách hàng"
                  className="pl-9"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Tên, số điện thoại, mã KH…"
                  value={query}
                />
              </div>
              <select
                aria-label="Lọc theo trạng thái"
                className="h-9 min-w-[170px] rounded-md border border-input bg-background px-3 text-sm"
                onChange={(event) => setStatus(event.target.value)}
                value={status}
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="PENDING">Chờ xử lý</option>
                <option value="SUCCESS">Thành công</option>
                <option value="DUPLICATE">Trùng dữ liệu</option>
                <option value="FAILED">Thất bại</option>
                <option value="SKIPPED">Bỏ qua</option>
                <option value="UNKNOWN">Chưa xác định</option>
              </select>
            </div>
          </div>
          {filtered.length ? (
            <div className="app-scrollbar overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-muted/70 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Dòng Excel</th>
                    <th className="px-4 py-3 font-medium">Tên khách hàng</th>
                    <th className="px-4 py-3 font-medium">SĐT KH</th>
                    <th className="px-4 py-3 font-medium">Mã KH</th>
                    <th className="px-4 py-3 font-medium">Loại xe</th>
                    <th className="px-4 py-3 font-medium">Huyện / TP</th>
                    <th className="px-4 py-3 font-medium">Trạng thái</th>
                    <th className="px-4 py-3 font-medium">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((record) => (
                    <tr key={record.id}>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {record.sourceRow}
                      </td>
                      <td className="px-4 py-3 font-medium">{record.name || "—"}</td>
                      <td className="px-4 py-3 font-mono text-xs">{record.phone || "—"}</td>
                      <td className="px-4 py-3 font-mono text-xs">{record.customerCode || "—"}</td>
                      <td className="px-4 py-3">{record.vehicleType || "—"}</td>
                      <td className="px-4 py-3">{record.district || "—"}</td>
                      <td className="px-4 py-3">
                        <StatusTag status={record.status as CustomerStatus} />
                      </td>
                      <td
                        className="max-w-[240px] truncate px-4 py-3 text-xs text-muted-foreground"
                        title={record.error}
                      >
                        {record.error || `${Object.keys(record.original).length} cột nguồn`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-5 py-14 text-center">
              <UsersRound aria-hidden="true" className="mx-auto size-7 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">
                {records.length ? "Không tìm thấy khách hàng phù hợp" : "Chưa có khách hàng"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {records.length
                  ? "Thử từ khóa hoặc trạng thái khác."
                  : "Nhập tệp Excel để xem danh sách tại đây."}
              </p>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
