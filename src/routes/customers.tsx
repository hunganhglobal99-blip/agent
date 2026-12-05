import { createFileRoute } from "@tanstack/react-router";

import { CustomersPage } from "@/components/pages/customers-page";

export const Route = createFileRoute("/customers")({
  head: () => ({
    meta: [
      { title: "Danh sách khách hàng · AUTO APPSHEET" },
      {
        name: "description",
        content: "Tra cứu dữ liệu khách hàng đã đọc từ Excel và trạng thái kiểm tra.",
      },
      { property: "og:title", content: "Danh sách khách hàng · AUTO APPSHEET" },
      {
        property: "og:description",
        content: "Tra cứu dữ liệu khách hàng đã đọc từ Excel và trạng thái kiểm tra.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CustomersPage,
});
