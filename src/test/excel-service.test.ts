import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";

import { parseExcelFile } from "@/services/excel-service";

describe("Excel import", () => {
  it("finds headers below blank rows, normalizes phone, and keeps extra source columns", async () => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      [],
      [],
      [
        "STT",
        "SĐT",
        "",
        "Màu xe",
        "Tên KH",
        "Loại xe",
        "Tình trạng KH",
        "Nguồn KH",
        "Huyện/TP",
        "Ghi chú TVBH",
      ],
      [
        1,
        "982345830",
        "",
        "Xanh",
        "Nguyễn An",
        "VF 8",
        "Mới",
        "Website",
        "Hà Nội",
        "Khách ưu tiên",
      ],
      [
        2,
        "0982345830",
        "",
        "Đỏ",
        "Trần Bình",
        "VF 9",
        "Đã liên hệ",
        "Showroom",
        "Đà Nẵng",
        "Dòng trùng",
      ],
      [3, "123", "", "Trắng", "Lê Cường", "VF 5", "Đang tư vấn", "Hotline", "TP HCM", "Số sai"],
    ]);
    XLSX.utils.book_append_sheet(workbook, sheet, "Khách hàng");
    const data = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
    const file = { name: "khach-hang.xlsx", arrayBuffer: async () => data };

    const result = await parseExcelFile(file);

    expect(result.headerRow).toBe(3);
    expect(result.sourceColumns).toContain("Cột 3");
    expect(result.records).toHaveLength(3);
    expect(result.records[0]).toMatchObject({
      sourceRow: 4,
      phone: "0982345830",
      customerCode: "09823458",
      status: "PENDING",
      vehicleType: "VF 8",
      color: "Xanh",
      customerStatus: "Mới",
      source: "Website",
      district: "Hà Nội",
      original: { STT: "1", "Ghi chú TVBH": "Khách ưu tiên" },
    });
    expect(result.records[1]).toMatchObject({
      phone: "0982345830",
      customerCode: "09823458",
      status: "DUPLICATE",
      vehicleType: "VF 9",
      color: "Đỏ",
      customerStatus: "Đã liên hệ",
      source: "Showroom",
      district: "Đà Nẵng",
      original: { STT: "2", "Ghi chú TVBH": "Dòng trùng" },
    });
    expect(result.records[2]).toMatchObject({
      status: "SKIPPED",
      vehicleType: "VF 5",
      customerStatus: "Đang tư vấn",
      source: "Hotline",
      district: "TP HCM",
      original: { STT: "3", "Ghi chú TVBH": "Số sai" },
    });
  });

  it("finds customer data after a cover sheet", async () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Hướng dẫn"]]), "Bìa");
    const customers = XLSX.utils.aoa_to_sheet([
      ["Họ và tên", "Số điện thoại khách hàng"],
      ["Nguyễn An", "0982345830"],
    ]);
    XLSX.utils.book_append_sheet(workbook, customers, "Khách hàng");
    const data = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;

    const result = await parseExcelFile({ name: "khach-hang.xlsx", arrayBuffer: async () => data });

    expect(result.sheetName).toBe("Khách hàng");
    expect(result.records).toMatchObject([{ name: "Nguyễn An", status: "PENDING" }]);
  });
});
