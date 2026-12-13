import AccessLayout from "@/app/login/access-layout";
import { redirect } from "next/navigation";
import { needsInstallation } from "@/server/auth/registration";
import RegisterForm from "@/components/register-form";

export const dynamic = "force-dynamic";
export default async function RegisterPage() {
  if (await needsInstallation()) redirect("/instalar");
  if (process.env.ALLOW_SIGNUP !== "true") redirect("/login");
  return <AccessLayout><RegisterForm /></AccessLayout>;
}
