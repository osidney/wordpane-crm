import { AccountPasswordForm } from "@/components/account-password-form";
import { getBrandingContext } from "@/server/branding";
import { smtpEnabled } from "@/server/mail/smtp";

export const dynamic = "force-dynamic";

export default async function RecoverPasswordPage() {
  const { organizationId } = await getBrandingContext();
  const canRecover = organizationId ? await smtpEnabled(organizationId) : false;
  return <AccountPasswordForm recoveryUnavailable={!canRecover} />;
}
