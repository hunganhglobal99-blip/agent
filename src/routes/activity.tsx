import { createFileRoute } from "@tanstack/react-router";

import { ActivityPage } from "@/components/pages/activity-page";

export const Route = createFileRoute("/activity")({
  head: () => ({
    meta: [
      { title: "Nhật ký hoạt động · AUTO APPSHEET" },
      {
        name: "description",
        content: "Xem nhật ký đọc và kiểm tra dữ liệu khách hàng trong AUTO APPSHEET.",
      },
      { property: "og:title", content: "Nhật ký hoạt động · AUTO APPSHEET" },
      {
        property: "og:description",
        content: "Xem nhật ký đọc và kiểm tra dữ liệu khách hàng trong AUTO APPSHEET.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ActivityPage,
});
