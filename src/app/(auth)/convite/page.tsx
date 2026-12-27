import type { Metadata } from "next";
import AccessLayout from "@/app/login/access-layout";
import { AcceptTeamInvitation } from "./accept-team-invitation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Convite para a equipe",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function InvitationPage() {
  return (
    <AccessLayout>
      <AcceptTeamInvitation />
    </AccessLayout>
  );
}
