import styles from "./login.module.css";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-mark";
import LoginForm from "@/components/login-form";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { needsInstallation } from "@/server/auth/registration";
import { getBranding } from "@/server/branding";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await needsInstallation()) redirect("/instalar");
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <header className={styles.brand}><BrandLogo branding={branding} /></header>
        <LoginForm allowRegistration={process.env.ALLOW_SIGNUP === "true"} />
      </div>
    </main>
  );
}
