import { redirect } from "next/navigation";
import { needsInstallation } from "@/server/auth/registration";
import RegisterForm from "@/components/register-form";

export const dynamic = "force-dynamic";
export default async function InstallPage() {
  if (!(await needsInstallation())) redirect("/login");
  return <RegisterForm installing requiresCode={Boolean(process.env.SETUP_TOKEN)} />;
}
