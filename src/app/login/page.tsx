import { DEFAULT_BRANDING } from "@/lib/branding";
import { redirect } from "next/navigation";
import LoginForm from "@/components/login-form";
import AccessLayout from "./access-layout";
import { needsInstallation } from "@/server/auth/registration";
import { getBrandingContext } from "@/server/branding";
import { emailLoginEnabled } from "@/server/mail/smtp";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await needsInstallation()) redirect("/instalar");
  const { organizationId, branding } = await getBrandingContext()
    .catch(() => ({ organizationId: null, branding: DEFAULT_BRANDING }));
  const showCodeLogin = organizationId ? await emailLoginEnabled(organizationId) : false;
  return <AccessLayout brand={branding}>
    <LoginForm allowRegistration={process.env.ALLOW_SIGNUP === "true"} codeLoginEnabled={showCodeLogin} />
  </AccessLayout>;
}
