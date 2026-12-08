import { createFileRoute } from "@tanstack/react-router";

import { CollectCustomerInfoPage } from "@/components/pages/collect-customer-info-page";

export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Cập nhật khách hàng · AUTO APPSHEET" },
      {
        name: "description",
        content: "Cập nhật khách hàng trong Báo cáo AppSheet.",
      },
      { property: "og:title", content: "Cập nhật khách hàng · AUTO APPSHEET" },
      {
        property: "og:description",
        content: "Cập nhật khách hàng trong Báo cáo AppSheet.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CollectCustomerInfoPage,
});
