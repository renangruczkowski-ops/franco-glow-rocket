import { createFileRoute, redirect } from "@tanstack/react-router";

// Preserve bookmarks to the retired embedded catalog.
export const Route = createFileRoute("/bms-notion")({
  beforeLoad: () => {
    throw redirect({ to: "/bms-com-gastos", replace: true, statusCode: 301 });
  },
});
