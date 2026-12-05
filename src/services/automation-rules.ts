import type { CustomerRecord } from "@/types/customer";

export function hasSupportedCustomerSource(source: string): boolean {
  return source.trim().toLowerCase() === "internet";
}

export function appSheetDistrict(value: string): string {
  const district = value.trim();
  return !district || /^chưa\s+rõ$/iu.test(district) ? "Khác" : district;
}

export function hasValidCustomerIdentity(record: CustomerRecord): boolean {
  return (
    record.status === "PENDING" &&
    hasSupportedCustomerSource(record.source) &&
    /^\d{10}$/.test(record.phone) &&
    record.customerCode === record.phone.slice(0, 8) &&
    Boolean(record.name.trim())
  );
}

export function isEligibleAutomationRecord(record: CustomerRecord): boolean {
  return getAutomationSkipReason(record) === "";
}

export function getAutomationSkipReason(record: CustomerRecord): string {
  if (record.status !== "PENDING") return "Dòng không ở trạng thái chờ xử lý.";
  if (!hasSupportedCustomerSource(record.source)) {
    return `Nguồn KH “${record.source || "(trống)"}” không phải Internet.`;
  }
  if (!/^\d{10}$/.test(record.phone)) return "Số điện thoại phải có đúng 10 chữ số.";
  if (record.customerCode !== record.phone.slice(0, 8)) {
    return "Mã KH không khớp 8 số đầu của số điện thoại.";
  }
  if (!record.name.trim()) return "Thiếu tên khách hàng.";
  const missingDropdown = [
    ["vehicleType", "Loại xe"],
    ["color", "Màu xe"],
    ["customerStatus", "Tình trạng khách hàng"],
  ].find(([key]) => !record[key as keyof CustomerRecord].toString().trim());
  if (missingDropdown) return `Thiếu giá trị dropdown “${missingDropdown[1]}”.`;
  return "";
}
