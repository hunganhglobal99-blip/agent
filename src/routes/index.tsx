import { createFileRoute } from "@tanstack/react-router";

import { OverviewPage } from "@/components/pages/overview-page";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tổng quan · AUTO APPSHEET HungAnh Agent" },
      {
        name: "description",
        content:
          "Theo dõi phiên xử lý dữ liệu Excel khách hàng trong AUTO APPSHEET của HungAnh Agent.",
      },
      { property: "og:title", content: "Tổng quan · AUTO APPSHEET HungAnh Agent" },
      {
        property: "og:description",
        content:
          "Theo dõi phiên xử lý dữ liệu Excel khách hàng trong AUTO APPSHEET của HungAnh Agent.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OverviewPage,
});
