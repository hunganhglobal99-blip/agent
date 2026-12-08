import * as XLSX from "xlsx";
import { BACKUP_COLUMNS, type CustomerBackup } from "../types/customer-backup";

export function createCustomerBackupWorkbook(backup: CustomerBackup): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const headers = [...new Set([...BACKUP_COLUMNS, ...backup.customers.flatMap(Object.keys)])];
  const customers = XLSX.utils.aoa_to_sheet([
    headers,
    ...backup.customers.map((customer) => headers.map((header) => customer[header] ?? "")),
  ]);
  customers["!cols"] = headers.map((header) => ({ wch: Math.max(18, header.length + 2) }));
  customers["!autofilter"] = { ref: customers["!ref"]! };
  XLSX.utils.book_append_sheet(workbook, customers, "Khách hàng");
  if (backup.issues.length || backup.status.phase !== "completed") {
    const issues = XLSX.utils.aoa_to_sheet([
      [
        "Trạng thái",
        backup.status.phase === "completed" ? "Đã duyệt xong" : "Bản sao lưu chưa hoàn tất",
      ],
      ["Mã KH", "Lý do"],
      ...backup.issues.map(({ code, reason }) => [code, reason]),
    ]);
    issues["!cols"] = [{ wch: 20 }, { wch: 65 }];
    XLSX.utils.book_append_sheet(workbook, issues, "Cần kiểm tra");
  }
  return workbook;
}

export function downloadCustomerBackup(backup: CustomerBackup): void {
  const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  XLSX.writeFile(createCustomerBackupWorkbook(backup), `sao-luu-khach-hang-${date}.xlsx`);
}
