import { createFileRoute } from "@tanstack/react-router";

import { OverviewPage } from "@/components/pages/overview-page";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tổng quan · AUTO APPSHEET VINFAST DL" },
      {
        name: "description",
        content:
          "Theo dõi phiên xử lý dữ liệu Excel khách hàng trong AUTO APPSHEET của VINFAST DL.",
      },
      { property: "og:title", content: "Tổng quan · AUTO APPSHEET VINFAST DL" },
      {
        property: "og:description",
        content:
          "Theo dõi phiên xử lý dữ liệu Excel khách hàng trong AUTO APPSHEET của VINFAST DL.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OverviewPage,
});
