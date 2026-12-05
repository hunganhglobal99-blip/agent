import * as XLSX from "xlsx";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseExcelFile } from "@/services/excel-service";
import { downloadCustomerReport, downloadReport } from "@/services/report-service";
import type { CustomerRecord, CustomerStatus } from "@/types/customer";

const { writeFileMock } = vi.hoisted(() => ({ writeFileMock: vi.fn() }));

vi.mock("xlsx", async (importOriginal) => {
  const actual = await importOriginal<typeof import("xlsx")>();
  return { ...actual, writeFile: writeFileMock };
});

function makeRecord(status: CustomerStatus, original: Record<string, string>): CustomerRecord {
  return {
    id: status,
    sourceRow: 2,
    phone: "0982345830",
    customerCode: "09823458",
    name: `Khách ${status}`,
    vehicleType: "VF 8",
    color: "Xanh",
    customerStatus: "Mới",
    source: "Website",
    district: "Hà Nội",
    status,
    error: "",
    importedAt: "2026-12-04T00:00:00.000Z",
    original,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Excel report export", () => {
  it.each([
    [undefined, "Tất cả khách hàng", "khach-hang-tat-ca.xlsx"],
    ["SUCCESS", "Thành công", "khach-hang-thanh-cong.xlsx"],
    ["DUPLICATE", "Trùng dữ liệu", "khach-hang-trung.xlsx"],
    ["FAILED", "Thất bại", "khach-hang-that-bai.xlsx"],
    ["SKIPPED", "Bỏ qua", "khach-hang-bo-qua.xlsx"],
    ["PENDING", "Đang chờ", "khach-hang-dang-cho.xlsx"],
    ["UNKNOWN", "Chưa xác định", "khach-hang-chua-xac-dinh.xlsx"],
  ] as const)("exports a re-importable workbook for %s", async (status, sheetName, fileName) => {
    writeFileMock.mockClear();
    const record = {
      ...makeRecord(status ?? "SUCCESS", { "Ghi chú": "Dữ liệu gốc", "SĐT KH": "Gốc" }),
      error: "Lý do",
    };
    downloadCustomerReport(
      [record, { ...makeRecord("PROCESSING", { "Cột bổ sung": "Giá trị" }), phone: "0971234567" }],
      status,
    );

    const [workbook, exportedName] = writeFileMock.mock.calls[0]!;
    expect(exportedName).toBe(fileName);
    expect(workbook.SheetNames).toEqual([sheetName]);
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" });
    expect(rows).toHaveLength(status ? 1 : 2);
    expect(rows[0]).toMatchObject({
      "Mã KH": record.customerCode,
      "SĐT KH": record.phone,
      "Tên khách hàng": record.name,
      "Loại xe": record.vehicleType,
      "Màu xe": record.color,
      "Tình trạng khách hàng": record.customerStatus,
      "Nguồn KH": record.source,
      "Huyện / TP": record.district,
      "Trạng thái": record.status,
      "Lý do": "Lý do",
      "Ghi chú": "Dữ liệu gốc",
      "SĐT KH (dữ liệu gốc)": "Gốc",
      "Cột bổ sung": "",
    });
    const data = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const imported = await parseExcelFile({ name: fileName, arrayBuffer: async () => data });
    expect(imported.records).toHaveLength(status ? 1 : 2);
    expect(imported.records[0]).toMatchObject({ name: record.name, phone: record.phone });
  });

  it("exports the summary and status sheets while retaining original column values", () => {
    writeFileMock.mockClear();
    const records = [
      makeRecord("SUCCESS", { "Ghi chú TVBH": "Ưu tiên", "Dropdown riêng": "Website" }),
      makeRecord("DUPLICATE", { "Ghi chú TVBH": "Trùng", "Dropdown riêng": "Showroom" }),
      makeRecord("FAILED", { "Ghi chú TVBH": "Sai SĐT", "Dropdown riêng": "Hotline" }),
      makeRecord("SKIPPED", { "Ghi chú TVBH": "Nguồn không hỗ trợ", "Dropdown riêng": "Showroom" }),
      makeRecord("UNKNOWN", { "Ghi chú TVBH": "Chưa xác định", "Dropdown riêng": "Sự kiện" }),
      makeRecord("PENDING", { "Ghi chú TVBH": "Chờ xử lý", "Dropdown riêng": "Giới thiệu" }),
    ];

    downloadReport(records, "khach-hang.xlsx");

    const workbook = writeFileMock.mock.calls[0]?.[0] as XLSX.WorkBook | undefined;
    expect(workbook).toBeDefined();
    if (!workbook) throw new Error("Report workbook was not passed to XLSX.writeFile.");

    const exportedData = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const exportedWorkbook = XLSX.read(exportedData, { type: "array" });
    expect(exportedWorkbook.SheetNames).toEqual([
      "Tổng quan",
      "Thành công",
      "Trùng dữ liệu",
      "Thất bại",
      "Bỏ qua",
      "Chưa xác định",
      "Đang chờ",
      "Chưa nhập được",
    ]);

    const reportSheets: Array<[string, CustomerStatus]> = [
      ["Thành công", "SUCCESS"],
      ["Trùng dữ liệu", "DUPLICATE"],
      ["Thất bại", "FAILED"],
      ["Bỏ qua", "SKIPPED"],
      ["Chưa xác định", "UNKNOWN"],
      ["Đang chờ", "PENDING"],
    ];
    for (const [sheetName, status] of reportSheets) {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(exportedWorkbook.Sheets[sheetName]!, {
        header: 1,
      });
      expect(rows).toHaveLength(2);
      expect(rows[1]?.[9]).toBe(status);
      expect(rows[0]?.slice(11)).toEqual(["Ghi chú TVBH", "Dropdown riêng"]);
      expect(rows[1]?.slice(11)).toEqual([
        records.find((record) => record.status === status)?.original["Ghi chú TVBH"],
        records.find((record) => record.status === status)?.original["Dropdown riêng"],
      ]);
    }

    const notImportedRows = XLSX.utils.sheet_to_json<unknown[]>(
      exportedWorkbook.Sheets["Chưa nhập được"]!,
      { header: 1 },
    );
    expect(notImportedRows).toHaveLength(6);
    expect(notImportedRows[1]?.[9]).toBe("DUPLICATE");
    expect(notImportedRows[3]?.[9]).toBe("SKIPPED");
    expect(notImportedRows[3]?.slice(11)).toEqual(["Nguồn không hỗ trợ", "Showroom"]);

    const overviewRows = XLSX.utils.sheet_to_json<unknown[]>(
      exportedWorkbook.Sheets["Tổng quan"]!,
      { header: 1 },
    );
    expect(overviewRows[1]).toEqual(["Tệp nguồn", "khach-hang.xlsx"]);
    expect(overviewRows).toContainEqual(["SUCCESS", 1]);
    expect(overviewRows).toContainEqual(["DUPLICATE", 1]);
    expect(overviewRows).toContainEqual(["FAILED", 1]);
    expect(overviewRows).toContainEqual(["SKIPPED", 1]);
    expect(overviewRows).toContainEqual(["UNKNOWN", 1]);
    expect(overviewRows).toContainEqual(["PENDING", 1]);
  });
});
