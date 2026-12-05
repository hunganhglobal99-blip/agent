import { describe, expect, it } from "vitest";

import {
  appSheetDistrict,
  getAutomationSkipReason,
  hasSupportedCustomerSource,
  hasValidCustomerIdentity,
  isEligibleAutomationRecord,
} from "@/services/automation-rules";
import type { CustomerRecord } from "@/types/customer";

function makeRecord(overrides: Partial<CustomerRecord> = {}): CustomerRecord {
  return {
    id: "record-1",
    sourceRow: 2,
    phone: "0901234567",
    customerCode: "09012345",
    name: "Synthetic Test",
    vehicleType: "VF3",
    color: "Trắng",
    customerStatus: "Đang theo dõi (Hot)",
    source: "Internet",
    district: "Hà Nội",
    status: "PENDING",
    error: "",
    importedAt: "",
    original: {},
    ...overrides,
  };
}

describe("Automation eligibility", () => {
  it("accepts Internet regardless of capitalization and surrounding whitespace", () => {
    expect(hasSupportedCustomerSource("Internet")).toBe(true);
    expect(hasSupportedCustomerSource(" internet ")).toBe(true);
    expect(hasSupportedCustomerSource("INTERNET")).toBe(true);
    expect(hasSupportedCustomerSource("Hội chợ")).toBe(false);
    expect(hasSupportedCustomerSource("")).toBe(false);
  });

  it("requires a pending, complete record and a matching customer code", () => {
    expect(isEligibleAutomationRecord(makeRecord())).toBe(true);
    expect(isEligibleAutomationRecord(makeRecord({ source: "Hội chợ" }))).toBe(false);
    expect(isEligibleAutomationRecord(makeRecord({ status: "SUCCESS" }))).toBe(false);
    expect(isEligibleAutomationRecord(makeRecord({ phone: "090123456" }))).toBe(false);
    expect(isEligibleAutomationRecord(makeRecord({ customerCode: "09000000" }))).toBe(false);
    expect(isEligibleAutomationRecord(makeRecord({ district: "" }))).toBe(true);
    expect(getAutomationSkipReason(makeRecord({ source: "Showroom" }))).toContain(
      "không phải Internet",
    );
    expect(getAutomationSkipReason(makeRecord({ phone: "090123456" }))).toContain("10 chữ số");
    expect(getAutomationSkipReason(makeRecord({ name: "" }))).toContain("Thiếu tên");
    expect(getAutomationSkipReason(makeRecord({ color: "" }))).toContain("Màu xe");
  });

  it("uses Khác for missing districts and keeps a supplied district", () => {
    expect(appSheetDistrict(" ")).toBe("Khác");
    expect(appSheetDistrict("CHƯA  RÕ")).toBe("Khác");
    expect(appSheetDistrict(" Cửa Lò ")).toBe("Cửa Lò");
  });

  it("allows a synthetic test identity to receive live dropdown choices", () => {
    const synthetic = makeRecord({
      vehicleType: "",
      color: "",
      customerStatus: "",
      district: "",
    });
    expect(hasValidCustomerIdentity(synthetic)).toBe(true);
    expect(isEligibleAutomationRecord(synthetic)).toBe(false);
  });
});
