import type { BackupStatus, CustomerBackup, CustomerUpdateSchedule } from "@/types/customer-backup";

async function request<T>(path: string, init?: RequestInit, password?: string): Promise<T> {
  const headers = new Headers(init?.headers);
  if (password !== undefined)
    headers.set("x-customer-backup-password", encodeURIComponent(password));
  const response = await fetch(`/__local/chrome/backup/${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    ...init,
    headers,
  }).catch(() => {
    throw new Error("Không kết nối được dịch vụ sao lưu trên máy này.");
  });
  const result = await response.json().catch(() => null);
  if (result === null && response.ok && path === "schedule") return result as T;
  if (!result) throw new Error("Hãy mở AUTO APPSHEET qua localhost để sao lưu.");
  if (!response.ok) throw new Error(result.error || "Không thực hiện được yêu cầu sao lưu.");
  return result as T;
}

export function getBackupStatus(password?: string): Promise<BackupStatus> {
  return request("status", undefined, password);
}

function start(
  targetUrl: string,
  path: "update" | "start",
  password?: string,
): Promise<BackupStatus> {
  return request(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUrl }),
    },
    password,
  );
}

export function startCustomerUpdate(targetUrl: string): Promise<BackupStatus> {
  return start(targetUrl, "update");
}

export function startCustomerBackup(targetUrl: string, password: string): Promise<BackupStatus> {
  return start(targetUrl, "start", password);
}

export function stopCustomerBackup(password?: string): Promise<BackupStatus> {
  return request("stop", { method: "POST" }, password);
}

export function retryCustomerBackupDelivery(): Promise<BackupStatus> {
  return request("retry-delivery", { method: "POST" });
}

export function getCustomerBackup(password: string): Promise<CustomerBackup> {
  return request("data", undefined, password);
}

export function getCustomerUpdateSchedule(): Promise<CustomerUpdateSchedule | null> {
  return request("schedule");
}

export function scheduleCustomerUpdate(targetUrl: string): Promise<CustomerUpdateSchedule> {
  return request("schedule", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targetUrl }),
  });
}

export function cancelCustomerUpdateSchedule(): Promise<CustomerUpdateSchedule> {
  return request("schedule", { method: "DELETE" });
}
