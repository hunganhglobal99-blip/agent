export type PhoneResult =
  | { valid: true; phone: string; customerCode: string; error: "" }
  | { valid: false; phone: string; customerCode: string; error: string };

export function normalizePhone(value: unknown): PhoneResult {
  const raw =
    typeof value === "number" && Number.isFinite(value) ? String(value) : String(value ?? "");
  const phone = raw.trim();

  if (/^\d{10}$/.test(phone)) {
    return { valid: true, phone, customerCode: phone.slice(0, 8), error: "" };
  }

  if (/^\d{9}$/.test(phone)) {
    const normalized = `0${phone}`;
    return { valid: true, phone: normalized, customerCode: normalized.slice(0, 8), error: "" };
  }

  return {
    valid: false,
    phone,
    customerCode: "",
    error: "Số điện thoại phải có 9 hoặc 10 chữ số.",
  };
}
