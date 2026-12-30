import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SmsFrame } from "@/components/sms-brasil/shared";
export const Route = createFileRoute("/sms")({
  component: () => (
    <SmsFrame>
      <Outlet />
    </SmsFrame>
  ),
});
