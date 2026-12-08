import { useMemo, useState } from "react";
import { Search, UsersRound } from "lucide-react";

import { StatusTag, statusNames } from "@/components/status-tag";
import { Input } from "@/components/ui/input";
import { getAutomationSkipReason } from "@/services/automation-rules";
import type { CustomerRecord } from "@/types/customer";

export function CustomerPreview({ records }: { records: CustomerRecord[] }) {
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
    <section
      id="xem-truoc-du-lieu"
      aria-labelledby="customer-preview-title"
      className="scroll-mt-24 rounded-lg border border-border bg-card"
    >
      <div className="px-4 pt-4">
        <h2 id="customer-preview-title" className="text-base font-semibold">
          Xem trước dữ liệu
        </h2>
      </div>
      <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
        <p className="text-sm text-muted-foreground">
          {filtered.length.toLocaleString("vi-VN")} / {records.length.toLocaleString("vi-VN")} khách
          hàng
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
            {Object.entries(statusNames).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {filtered.length ? (
        <div className="app-scrollbar overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="bg-muted/70 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Dòng Excel</th>
                <th className="px-4 py-3 font-medium">Tên khách hàng</th>
                <th className="px-4 py-3 font-medium">SĐT KH</th>
                <th className="px-4 py-3 font-medium">Mã KH</th>
                <th className="px-4 py-3 font-medium">Loại xe</th>
                <th className="px-4 py-3 font-medium">Màu xe</th>
                <th className="px-4 py-3 font-medium">Huyện / TP</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Kiểm tra</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((record) => {
                const detail =
                  record.error ||
                  (record.status === "PENDING" ? getAutomationSkipReason(record) : "") ||
                  `${Object.keys(record.original).length} cột nguồn được giữ lại`;
                return (
                  <tr key={record.id}>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {record.sourceRow}
                    </td>
                    <td className="px-4 py-3 font-medium">{record.name || "—"}</td>
                    <td className="px-4 py-3 font-mono text-xs">{record.phone || "—"}</td>
                    <td className="px-4 py-3 font-mono text-xs">{record.customerCode || "—"}</td>
                    <td className="px-4 py-3">{record.vehicleType || "—"}</td>
                    <td className="px-4 py-3">{record.color || "—"}</td>
                    <td className="px-4 py-3">{record.district || "—"}</td>
                    <td className="px-4 py-3">
                      <StatusTag status={record.status} />
                    </td>
                    <td
                      className="max-w-[240px] truncate px-4 py-3 text-xs text-muted-foreground"
                      title={detail}
                    >
                      {detail}
                    </td>
                  </tr>
                );
              })}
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
  );
}
