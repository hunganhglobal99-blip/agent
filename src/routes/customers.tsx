import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/customers")({
  beforeLoad: () => {
    throw redirect({ to: "/import", hash: "xem-truoc-du-lieu", replace: true });
  },
});
