import { createFileRoute } from "@tanstack/react-router";

import { CollectCustomerInfoPage } from "@/components/pages/collect-customer-info-page";

export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Thu thập thông tin · AUTO APPSHEET" },
      {
        name: "description",
        content: "Sao lưu thông tin khách hàng từ AppSheet ra Excel.",
      },
      { property: "og:title", content: "Thu thập thông tin · AUTO APPSHEET" },
      {
        property: "og:description",
        content: "Sao lưu thông tin khách hàng từ AppSheet ra Excel.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CollectCustomerInfoPage,
});
