import * as XLSX from "xlsx";

import type { CustomerRecord } from "@/types/customer";
import { normalizePhone } from "@/services/validation-service";

type FieldKey =
  "name" | "phone" | "vehicleType" | "color" | "customerStatus" | "source" | "district";

const HEADER_ALIASES: Record<FieldKey, string[]> = {
  name: ["tenkh", "tenkhachhang", "hovaten", "hoten"],
  phone: ["sdt", "sodienthoai", "sdtkh", "dienthoai", "sodienthoaikhachhang", "sodienthoaikh"],
  vehicleType: ["loaixe"],
  color: ["mauxe"],
  customerStatus: ["tinhtrangkhachhang", "tinhtrangkh"],
  source: ["nguonkhachhang", "nguonkh"],
  district: ["huyentp", "huyenthphcm", "huyen", "thanhpho", "quanhuyen"],
};

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function findHeaderRow(
  rows: unknown[][],
): { rowIndex: number; columns: Partial<Record<FieldKey, number>> } | null {
  let best: { rowIndex: number; columns: Partial<Record<FieldKey, number>>; score: number } | null =
    null;
  const fields = Object.keys(HEADER_ALIASES) as FieldKey[];

  for (const [rowIndex, row] of rows.slice(0, 60).entries()) {
    const columns: Partial<Record<FieldKey, number>> = {};
    row.forEach((value, columnIndex) => {
      const header = normalizeHeader(value);
      const field = fields.find((candidate) => HEADER_ALIASES[candidate].includes(header));
      if (field && columns[field] === undefined) columns[field] = columnIndex;
    });
    const score = Object.keys(columns).length;
    if (
      columns.name !== undefined &&
      columns.phone !== undefined &&
      (!best || score > best.score)
    ) {
      best = { rowIndex, columns, score };
    }
  }

  if (!best) return null;
  return { rowIndex: best.rowIndex, columns: best.columns };
}

function cellText(sheet: XLSX.WorkSheet, row: number, column: number): string {
  const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
  if (!cell) return "";

  if (typeof cell.v === "number" && Number.isFinite(cell.v)) {
    const formatted = XLSX.utils.format_cell(cell).trim();
    if (/^\d+$/.test(formatted)) return formatted;
    if (Number.isInteger(cell.v)) return String(cell.v);
    return formatted;
  }

  return String(cell.w ?? cell.v ?? "").trim();
}

function valueFor(
  row: string[],
  columns: Partial<Record<FieldKey, number>>,
  field: FieldKey,
): string {
  const column = columns[field];
  return column === undefined ? "" : (row[column] ?? "");
}

function createId(row: number): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${row}`;
}

export type ExcelImportResult = {
  sheetName: string;
  headerRow: number;
  sourceColumns: string[];
  records: CustomerRecord[];
};

export async function parseExcelFile(
  file: Pick<File, "name" | "arrayBuffer">,
): Promise<ExcelImportResult> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
  if (!workbook.SheetNames.length) throw new Error("Tệp Excel không có trang tính nào.");
  let emptyResult: ExcelImportResult | null = null;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const result = parseSheet(sheetName, sheet);
    if (result?.records.length) return result;
    emptyResult ??= result;
  }
  if (emptyResult) return emptyResult;
  throw new Error("Không tìm thấy dòng tiêu đề có cả cột Tên KH và SĐT.");
}

function parseSheet(sheetName: string, sheet: XLSX.WorkSheet): ExcelImportResult | null {
  const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1:A1");
  const rows: string[][] = [];
  for (let sourceRow = range.s.r; sourceRow <= range.e.r; sourceRow += 1) {
    const row: string[] = [];
    for (let column = range.s.c; column <= range.e.c; column += 1) {
      row.push(cellText(sheet, sourceRow, column));
    }
    rows.push(row);
  }
  const header = findHeaderRow(rows);
  if (!header) return null;

  const headerValues = rows[header.rowIndex] ?? [];
  const sourceColumns = headerValues.map(
    (value, index) => String(value ?? "").trim() || `Cột ${index + 1}`,
  );
  const seenCodes = new Set<string>();
  const importedAt = new Date().toISOString();
  const records: CustomerRecord[] = [];

  for (let rowIndex = header.rowIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const rowValues = rows[rowIndex] ?? [];
    const original: Record<string, string> = {};
    sourceColumns.forEach((label, columnIndex) => {
      const value = rowValues[columnIndex] ?? "";
      if (value !== "") original[label] = value;
    });
    if (Object.keys(original).length === 0) continue;

    const name = valueFor(rowValues, header.columns, "name");
    const phoneResult = normalizePhone(valueFor(rowValues, header.columns, "phone"));
    let status: CustomerRecord["status"] = "PENDING";
    let error = "";

    if (!phoneResult.valid) {
      status = "SKIPPED";
      error = phoneResult.error;
    } else if (!name.trim()) {
      status = "SKIPPED";
      error = "Thiếu tên khách hàng.";
    } else if (seenCodes.has(phoneResult.customerCode)) {
      status = "DUPLICATE";
      error = "Trùng mã khách hàng trong cùng tệp Excel.";
    } else {
      seenCodes.add(phoneResult.customerCode);
    }

    records.push({
      id: createId(range.s.r + rowIndex + 1),
      sourceRow: range.s.r + rowIndex + 1,
      phone: phoneResult.phone,
      customerCode: phoneResult.customerCode,
      name: name.trim(),
      vehicleType: valueFor(rowValues, header.columns, "vehicleType"),
      color: valueFor(rowValues, header.columns, "color"),
      customerStatus: valueFor(rowValues, header.columns, "customerStatus"),
      source: valueFor(rowValues, header.columns, "source"),
      district: valueFor(rowValues, header.columns, "district"),
      status,
      error,
      importedAt,
      original,
    });
  }

  return { sheetName, headerRow: range.s.r + header.rowIndex + 1, sourceColumns, records };
}
