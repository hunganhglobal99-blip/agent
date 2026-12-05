import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/components/pages/settings-page";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Cài đặt · AUTO APPSHEET" },
      {
        name: "description",
        content: "Cấu hình trình duyệt, website mục tiêu, thời gian chờ và lưu phiên.",
      },
      { property: "og:title", content: "Cài đặt · AUTO APPSHEET" },
      {
        property: "og:description",
        content: "Cấu hình trình duyệt, website mục tiêu, thời gian chờ và lưu phiên.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});
