import AccessLayout from "@/app/login/access-layout";
import { AccountPasswordForm } from "@/components/account-password-form";

export default async function ResetPasswordPage({
  searchParams,
}: { searchParams: Promise<{ token?: string; convite?: string; error?: string }> }) {
  const { token, convite, error } = await searchParams;
  const validToken = !error && typeof token === "string" && /^[a-zA-Z0-9_-]{24}$/.test(token) ? token : undefined;
  return <AccessLayout><AccountPasswordForm token={validToken} reset invitation={convite === "1"} /></AccessLayout>;
}
