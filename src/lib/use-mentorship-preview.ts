import { mentorshipToolsPreview } from "@/lib/contact-tools";
import { useAdminIdentity } from "@/lib/use-admin-identity";

/** Mentorias, Ferramentas e WhatsApp: liberados na prévia e, no site no ar, só para Admin/Super Admin. */
export function useMentorshipPreview(): boolean {
  const isAdmin = useAdminIdentity().isAdmin;
  return mentorshipToolsPreview || isAdmin;
}
