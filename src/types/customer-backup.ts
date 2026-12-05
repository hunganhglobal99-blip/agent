export const BACKUP_COLUMNS = [
  "Mã KH",
  "SĐT KH",
  "Tên khách hàng",
  "Loại xe",
  "Màu xe",
  "Tình trạng khách hàng",
  "Nguồn KH",
  "Huyện / TP",
  "Tỉnh",
  "Chi nhánh",
  "TVBH",
  "Ghi chú",
  "Ngày liên hệ lần đầu",
  "Thời điểm liên hệ mới nhất",
] as const;

export type BackupCustomer = Record<string, string>;

export type BackupStatus = {
  phase: "idle" | "running" | "stopping" | "stopped" | "completed" | "failed";
  collected: number;
  issues: number;
  message: string;
  updating?: boolean;
  updated?: number;
  updateIssues?: number;
};

export type CustomerBackup = {
  customers: BackupCustomer[];
  issues: Array<{ code: string; reason: string }>;
  status: BackupStatus;
};
