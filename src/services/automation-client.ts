import type { AutomationSnapshot } from "@/types/automation";
import type { AppSettings, CustomerRecord } from "@/types/customer";

async function request<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<T> {
  let response: Response;
  try {
    const init: RequestInit = { method, cache: "no-store" };
    if (body !== undefined) {
      init.headers = { "Content-Type": "application/json" };
      init.body = JSON.stringify(body);
    }
    response = await fetch(`/__local/chrome/automation/${path}`, init);
  } catch {
    throw new Error("Không kết nối được Automation Engine local.");
  }

  if (!(response.headers.get("content-type") ?? "").includes("application/json")) {
    throw new Error("Hãy mở bản ứng dụng chạy trên localhost để tự động nhập AppSheet.");
  }

  const result = (await response.json().catch(() => null)) as
    (Partial<T> & { error?: string }) | null;
  if (!response.ok) {
    throw new Error(result?.error || `Automation Engine trả về lỗi HTTP ${response.status}.`);
  }
  if (!result) throw new Error("Automation Engine trả về dữ liệu không hợp lệ.");
  return result as T;
}

export function getAutomationStatus(): Promise<AutomationSnapshot> {
  return request("status", "GET");
}

export function startAutomation(
  records: CustomerRecord[],
  settings: AppSettings,
): Promise<AutomationSnapshot> {
  return request("start", "POST", { records, settings });
}

export function pauseAutomation(): Promise<AutomationSnapshot> {
  return request("pause", "POST");
}

export function resumeAutomation(): Promise<AutomationSnapshot> {
  return request("resume", "POST");
}

export function stopAutomation(): Promise<AutomationSnapshot> {
  return request("stop", "POST");
}
