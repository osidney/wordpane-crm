import { redirect } from "next/navigation";
import { needsInstallation } from "@/server/auth/registration";
import LoginForm from "@/components/login-form";

export const dynamic = "force-dynamic";
export default async function LoginPage() {
  if (await needsInstallation()) redirect("/instalar");
  return <LoginForm allowRegistration={process.env.ALLOW_SIGNUP === "true"} />;
}
