import { describe, expect, it } from "vitest";

import { normalizePhone } from "@/services/validation-service";

describe("phone normalization", () => {
  it("keeps a ten-digit phone number and derives its first eight digits as the customer code", () => {
    expect(normalizePhone("0982345830")).toEqual({
      valid: true,
      phone: "0982345830",
      customerCode: "09823458",
      error: "",
    });
  });

  it("adds a leading zero to a nine-digit phone number", () => {
    expect(normalizePhone("982345830")).toEqual({
      valid: true,
      phone: "0982345830",
      customerCode: "09823458",
      error: "",
    });
  });

  it("rejects phone numbers with any other digit count", () => {
    expect(normalizePhone("12345678")).toMatchObject({
      valid: false,
      customerCode: "",
      error: "Số điện thoại phải có 9 hoặc 10 chữ số.",
    });
  });
});
