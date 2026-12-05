import { createFileRoute } from "@tanstack/react-router";

import { ImportPage } from "@/components/pages/import-page";

export const Route = createFileRoute("/import")({
  head: () => ({
    meta: [
      { title: "Nhập liệu Excel · AUTO APPSHEET" },
      {
        name: "description",
        content: "Đọc, chuẩn hóa và xem trước danh sách khách hàng từ tệp Excel.",
      },
      { property: "og:title", content: "Nhập liệu Excel · AUTO APPSHEET" },
      {
        property: "og:description",
        content: "Đọc, chuẩn hóa và xem trước danh sách khách hàng từ tệp Excel.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ImportPage,
});
