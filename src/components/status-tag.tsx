import type { CustomerStatus } from "@/types/customer";

const statusNames: Record<CustomerStatus, string> = {
  PENDING: "Chờ xử lý",
  PROCESSING: "Đang xử lý",
  SUCCESS: "Thành công",
  DUPLICATE: "Trùng dữ liệu",
  FAILED: "Thất bại",
  SKIPPED: "Bỏ qua",
  UNKNOWN: "Chưa xác định",
};

const statusStyles: Record<CustomerStatus, string> = {
  PENDING: "border-border bg-muted text-muted-foreground",
  PROCESSING: "border-info/20 bg-info/10 text-info",
  SUCCESS: "border-success/20 bg-success/10 text-success",
  DUPLICATE: "border-warning/25 bg-warning/10 text-warning",
  FAILED: "border-danger/20 bg-danger/10 text-danger",
  SKIPPED: "border-muted-foreground/20 bg-muted text-muted-foreground",
  UNKNOWN: "border-info/20 bg-info/10 text-info",
};

export function StatusTag({ status }: { status: CustomerStatus }) {
  return (
    <span
      className={`inline-flex min-h-6 items-center rounded-md border px-2 py-0.5 text-xs font-medium ${statusStyles[status]}`}
    >
      {statusNames[status]}
    </span>
  );
}

export { statusNames };
