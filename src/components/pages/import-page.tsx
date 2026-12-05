import { useRef, useState, type ChangeEvent } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle, Check, FileSpreadsheet, Play, ShieldCheck, Upload } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { useWorkspace } from "@/components/app-provider";
import { StatusTag } from "@/components/status-tag";
import { Button } from "@/components/ui/button";
import { getAutomationSkipReason } from "@/services/automation-rules";
import { parseExcelFile, type ExcelImportResult } from "@/services/excel-service";
import type { CustomerRecord } from "@/types/customer";

function countStatus(records: CustomerRecord[], status: CustomerRecord["status"]): number {
  return records.filter((record) => record.status === status).length;
}

export function ImportPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const { records, fileName, importRecords, addActivity } = useWorkspace();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [latestResult, setLatestResult] = useState<ExcelImportResult | null>(null);
  const [checked, setChecked] = useState(false);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      setError("Chỉ hỗ trợ tệp Excel định dạng .xlsx hoặc .xls.");
      return;
    }

    setBusy(true);
    setError("");
    setChecked(false);
    try {
      const result = await parseExcelFile(file);
      if (result.records.length === 0) {
        throw new Error("Đã tìm thấy tiêu đề nhưng chưa có dòng khách hàng nào bên dưới.");
      }
      importRecords(file.name, result.records);
      setLatestResult(result);
    } catch (caught) {
      setLatestResult(null);
      setError(caught instanceof Error ? caught.message : "Không thể đọc tệp Excel này.");
    } finally {
      setBusy(false);
    }
  }

  function checkData() {
    setChecked(true);
    const invalid = countStatus(records, "SKIPPED");
    const duplicates = countStatus(records, "DUPLICATE");
    addActivity(
      `Đã kiểm tra ${records.length} dòng dữ liệu: ${invalid} dòng sẽ bỏ qua, ${duplicates} mã trùng trong tệp.`,
    );
  }

  const pendingRecords = records.filter((record) => record.status === "PENDING");
  const readyCount = pendingRecords.filter((record) => !getAutomationSkipReason(record)).length;
  const columns = latestResult?.sourceColumns ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-semibold uppercase text-brand">DỮ LIỆU ĐẦU VÀO</p>
            <h1 className="mt-2 text-3xl font-bold">Nhập liệu Excel</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Đọc cột theo tên, chuẩn hóa số điện thoại và xem trước trước khi sử dụng.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!records.length} onClick={checkData} variant="outline">
              <ShieldCheck aria-hidden="true" /> Kiểm tra dữ liệu
            </Button>
            <Button asChild>
              <Link to="/">
                <Play aria-hidden="true" /> Đến màn hình Chạy
              </Link>
            </Button>
          </div>
        </section>

        <section className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
          <div className="rounded-lg border border-border bg-card p-5 md:p-6">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-brand">
                <FileSpreadsheet aria-hidden="true" className="size-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Chọn tệp khách hàng</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Hỗ trợ .xlsx và .xls · tệp gốc không bị thay đổi
                </p>
              </div>
            </div>
            <div className="mt-5 rounded-lg border border-dashed border-border bg-muted/40 px-4 py-8 text-center">
              <Upload aria-hidden="true" className="mx-auto size-6 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">{fileName || "Chưa chọn tệp"}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Dòng tiêu đề được tự nhận diện, kể cả khi có dòng trống phía trên.
              </p>
              <input
                ref={inputRef}
                accept=".xlsx,.xls,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                onChange={handleFileChange}
                type="file"
              />
              <Button className="mt-4" disabled={busy} onClick={() => inputRef.current?.click()}>
                <FileSpreadsheet aria-hidden="true" /> {busy ? "Đang đọc tệp…" : "Chọn file Excel"}
              </Button>
            </div>
            {error && (
              <div
                className="mt-4 flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2.5 text-sm text-danger"
                role="alert"
              >
                <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {fileName && (
              <p className="mt-4 text-sm text-muted-foreground" role="status">
                {readyCount > 0
                  ? `${readyCount} dòng có đủ dữ liệu để chạy.`
                  : "Không có dòng đủ dữ liệu để nhập. Xem cột Kiểm tra để biết lý do."}
              </p>
            )}
            {checked && records.length > 0 && (
              <div
                className="mt-4 flex items-center gap-2 rounded-md border border-success/20 bg-success/5 px-3 py-2.5 text-sm text-success"
                role="status"
              >
                <Check aria-hidden="true" className="size-4 shrink-0" />
                Đã kiểm tra: {countStatus(records, "SKIPPED")} dòng cần bỏ qua,{" "}
                {countStatus(records, "DUPLICATE")} mã trùng trong tệp.
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border bg-card p-5 md:p-6">
            <h2 className="text-base font-semibold">Trường được nhận diện</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Ánh xạ theo tên cột, không theo vị trí.
            </p>
            <div className="mt-4 space-y-0 divide-y divide-border">
              {[
                ["Tên KH", "Tên khách hàng"],
                ["SĐT", "SĐT KH · Mã KH tự tạo"],
                ["Loại xe", "Loại xe"],
                ["Màu xe", "Màu xe"],
                ["Tình trạng khách hàng", "Tình trạng khách hàng"],
                ["Nguồn khách hàng", "Nguồn KH"],
                ["Huyện/TP", "Huyện / TP"],
              ].map(([source, destination]) => (
                <div
                  key={source}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <span className="text-muted-foreground">{source}</span>
                  <span className="text-right font-medium">{destination}</span>
                </div>
              ))}
            </div>
            {latestResult && (
              <p className="mt-4 rounded-md bg-muted px-3 py-2.5 text-xs leading-5 text-muted-foreground">
                Trang tính “{latestResult.sheetName}” · dòng tiêu đề {latestResult.headerRow} · giữ
                nguyên {columns.length} cột gốc.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-base font-semibold">Xem trước dữ liệu</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {records.length.toLocaleString("vi-VN")} dòng · kiểm tra trước khi chạy
              </p>
            </div>
            {records.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs">
                <StatusTag status="PENDING" />
                <StatusTag status="DUPLICATE" />
                <StatusTag status="SKIPPED" />
                <StatusTag status="FAILED" />
              </div>
            )}
          </div>
          {records.length ? (
            <div className="app-scrollbar overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-muted/70 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Dòng</th>
                    <th className="px-4 py-3 font-medium">Mã KH</th>
                    <th className="px-4 py-3 font-medium">SĐT KH</th>
                    <th className="px-4 py-3 font-medium">Tên khách hàng</th>
                    <th className="px-4 py-3 font-medium">Loại xe</th>
                    <th className="px-4 py-3 font-medium">Màu xe</th>
                    <th className="px-4 py-3 font-medium">Trạng thái</th>
                    <th className="px-4 py-3 font-medium">Kiểm tra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {records.slice(0, 12).map((record) => (
                    <tr key={record.id} className="align-top">
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {record.sourceRow}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{record.customerCode || "—"}</td>
                      <td className="px-4 py-3 font-mono text-xs">{record.phone || "—"}</td>
                      <td
                        className="max-w-[200px] truncate px-4 py-3 font-medium"
                        title={record.name}
                      >
                        {record.name || "—"}
                      </td>
                      <td className="px-4 py-3">{record.vehicleType || "—"}</td>
                      <td className="px-4 py-3">{record.color || "—"}</td>
                      <td className="px-4 py-3">
                        <StatusTag status={record.status} />
                      </td>
                      <td className="max-w-[240px] px-4 py-3 text-xs text-muted-foreground">
                        {record.error ||
                          (record.status === "PENDING" ? getAutomationSkipReason(record) : "") ||
                          `${Object.keys(record.original).length} cột nguồn được giữ lại`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {records.length > 12 && (
                <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
                  Đang hiển thị 12 trong {records.length} dòng. Mở danh sách khách hàng để xem tất
                  cả.
                </p>
              )}
            </div>
          ) : (
            <div className="px-5 py-12 text-center">
              <FileSpreadsheet
                aria-hidden="true"
                className="mx-auto size-7 text-muted-foreground"
              />
              <p className="mt-3 text-sm font-medium">Chưa có dữ liệu xem trước</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Chọn tệp Excel để bắt đầu kiểm tra.
              </p>
            </div>
          )}
        </section>

        <div className="flex flex-col gap-3 rounded-lg border border-warning/25 bg-warning/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-foreground">
            Điều khiển automation và theo dõi tiến độ thực tế tại Dashboard.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/">Mở Dashboard</Link>
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
