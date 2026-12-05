import type { ChromeActionResult, ChromeLaunchOptions, ChromeStatus } from "@/types/chrome";

async function request<T>(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    const init: RequestInit = { method, cache: "no-store", signal: signal ?? null };
    if (body !== undefined) {
      init.headers = { "Content-Type": "application/json" };
      init.body = JSON.stringify(body);
    }
    response = await fetch(`/__local/chrome${path}`, {
      ...init,
    });
  } catch {
    if (signal?.aborted)
      throw new Error("Dịch vụ Chrome local chưa phản hồi. Hãy thử kiểm tra lại.");
    throw new Error("Không kết nối được dịch vụ Chrome local. Hãy chạy ứng dụng trên máy này.");
  }

  const result = (await response.json().catch(() => null)) as
    (Partial<T> & { error?: string }) | null;
  if (signal?.aborted) throw new Error("Dịch vụ Chrome local chưa phản hồi. Hãy thử kiểm tra lại.");
  if (response.status === 404 || (response.ok && !result)) {
    throw new Error(
      "Không tìm thấy dịch vụ Chrome. Hãy mở ứng dụng qua localhost bằng bun run dev.",
    );
  }
  if (!response.ok) {
    throw new Error(result?.error || `Dịch vụ Chrome trả về lỗi HTTP ${response.status}.`);
  }
  if (!result) throw new Error("Dịch vụ Chrome trả về dữ liệu không hợp lệ.");
  return result as T;
}

export function getChromeStatus(): Promise<ChromeStatus> {
  return request("/status", "GET", undefined, AbortSignal.timeout(5000));
}

export function openChrome(options: ChromeLaunchOptions): Promise<ChromeActionResult> {
  return request("/manual-login", "POST", options);
}

export function checkChromeConnection(): Promise<ChromeActionResult> {
  return request("/check", "POST", undefined, AbortSignal.timeout(10000));
}

export function disconnectChrome(): Promise<ChromeActionResult> {
  return request("/disconnect", "POST");
}
