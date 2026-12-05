import * as XLSX from "xlsx";

import type { CustomerRecord, CustomerStatus } from "@/types/customer";

const reportGroups: Array<{ name: string; status: CustomerStatus }> = [
  { name: "Thành công", status: "SUCCESS" },
  { name: "Trùng dữ liệu", status: "DUPLICATE" },
  { name: "Thất bại", status: "FAILED" },
  { name: "Bỏ qua", status: "SKIPPED" },
  { name: "Chưa xác định", status: "UNKNOWN" },
  { name: "Đang chờ", status: "PENDING" },
];

const BASE_HEADERS = [
  "Dòng Excel",
  "Mã KH",
  "SĐT KH",
  "Tên khách hàng",
  "Loại xe",
  "Màu xe",
  "Tình trạng khách hàng",
  "Nguồn KH",
  "Huyện / TP",
  "Trạng thái",
  "Lý do",
];
function originalHeaders(records: CustomerRecord[]): Array<[string, string]> {
  const reserved = new Set(BASE_HEADERS);
  const sourceNames = new Set(records.flatMap((record) => Object.keys(record.original)));
  return Array.from(sourceNames, (sourceName) => {
    let header = sourceName;
    while (reserved.has(header)) header += " (dữ liệu gốc)";
    reserved.add(header);
    return [sourceName, header];
  });
}

function rowsFor(records: CustomerRecord[], originalColumns: Array<[string, string]>) {
  const headers = [...BASE_HEADERS, ...originalColumns.map(([, header]) => header)];
  return [
    headers,
    ...records.map((record) => [
      record.sourceRow,
      record.customerCode,
      record.phone,
      record.name,
      record.vehicleType,
      record.color,
      record.customerStatus,
      record.source,
      record.district,
      record.status,
      record.error,
      ...originalColumns.map(([sourceName]) => record.original[sourceName] ?? ""),
    ]),
  ];
}

export function createReportWorkbook(
  records: CustomerRecord[],
  sourceFileName: string,
): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const statuses: CustomerStatus[] = [
    "PENDING",
    "PROCESSING",
    "SUCCESS",
    "DUPLICATE",
    "FAILED",
    "SKIPPED",
    "UNKNOWN",
  ];
  const overview = [
    ["BÁO CÁO NHẬP LIỆU AUTO APPSHEET"],
    ["Tệp nguồn", sourceFileName || "Chưa có tệp"],
    ["Thời gian xuất", new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })],
    ["Tổng khách hàng", records.length],
    ["Trạng thái", "Số lượng"],
    ...statuses.map((status) => [
      status,
      records.filter((record) => record.status === status).length,
    ]),
    ["Chưa nhập được", records.filter((record) => record.status !== "SUCCESS").length],
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(overview), "Tổng quan");

  const sourceColumns = originalHeaders(records);
  reportGroups.forEach(({ name, status }) => {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet(
        rowsFor(
          records.filter((record) => record.status === status),
          sourceColumns,
        ),
      ),
      name,
    );
  });
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet(
      rowsFor(
        records.filter((record) => record.status !== "SUCCESS"),
        sourceColumns,
      ),
    ),
    "Chưa nhập được",
  );
  return workbook;
}

export function downloadReport(records: CustomerRecord[], sourceFileName: string): void {
  const workbook = createReportWorkbook(records, sourceFileName);
  XLSX.writeFile(workbook, `AUTO-APPSHEET-bao-cao-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

const exportNames: Record<CustomerStatus, string> = {
  SUCCESS: "thanh-cong",
  DUPLICATE: "trung",
  FAILED: "that-bai",
  SKIPPED: "bo-qua",
  PENDING: "dang-cho",
  PROCESSING: "dang-xu-ly",
  UNKNOWN: "chua-xac-dinh",
};

export function downloadCustomerReport(records: CustomerRecord[], status?: CustomerStatus): void {
  const selected = status ? records.filter((record) => record.status === status) : records;
  if (!selected.length) return;
  const sheetName = status
    ? (reportGroups.find((group) => group.status === status)?.name ?? "Đang xử lý")
    : "Tất cả khách hàng";
  const workbook = XLSX.utils.book_new();
  const rows = rowsFor(selected, originalHeaders(records));
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
  XLSX.writeFile(workbook, `khach-hang-${status ? exportNames[status] : "tat-ca"}.xlsx`);
}
