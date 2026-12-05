import type { BackupStatus, CustomerBackup } from "@/types/customer-backup";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/__local/chrome/backup/${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    ...init,
  }).catch(() => {
    throw new Error("Không kết nối được dịch vụ sao lưu trên máy này.");
  });
  const result = await response.json().catch(() => null);
  if (!result) throw new Error("Hãy mở AUTO APPSHEET qua localhost để sao lưu.");
  if (!response.ok) throw new Error(result.error || "Không thực hiện được yêu cầu sao lưu.");
  return result as T;
}

export function getBackupStatus(): Promise<BackupStatus> {
  return request("status");
}

export function startCustomerBackup(targetUrl: string, updating = false): Promise<BackupStatus> {
  return request(updating ? "update" : "start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targetUrl }),
  });
}

export function stopCustomerBackup(): Promise<BackupStatus> {
  return request("stop", { method: "POST" });
}

export function getCustomerBackup(): Promise<CustomerBackup> {
  return request("data");
}
