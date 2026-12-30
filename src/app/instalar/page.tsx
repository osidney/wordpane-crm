import { BookOpen, KeyRound } from "lucide-react";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-mark";
import RegisterForm from "@/components/register-form";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { needsInstallation } from "@/server/auth/registration";
import { getBranding, getBrandingPolicy } from "@/server/branding";
import styles from "@/app/login/login.module.css";

export const dynamic = "force-dynamic";

export default async function InstallPage() {
  if (!(await needsInstallation())) redirect("/login");
  if (process.env.WORDPANE_MANAGED_BRANDING === "1" && (await getBrandingPolicy()).revision === 0) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-bold">Estamos preparando seu CRM</h1>
        <p>O primeiro acesso será liberado assim que a identidade visual for configurada.</p>
        <a className="font-semibold text-brand-text" href="/instalar">Verificar novamente</a>
      </main>
    );
  }
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);

  return (
    <main className={styles.page}>
      <div aria-hidden className={styles.brandSurface} />
      <header className={styles.brand}><BrandLogo branding={branding} size="lg" /></header>
      <div className={styles.access}>
        <RegisterForm installing requiresCode={Boolean(process.env.SETUP_TOKEN)} />
      </div>
      <section className={styles.intro} aria-labelledby="setup-overview">
        <div className={styles.content}>
          <h2 id="setup-overview">Prepare seu CRM para começar.</h2>
          <p className={styles.overview}>
            Crie a conta de proprietário para configurar o ambiente da sua empresa e administrar os acessos.
          </p>
          <ol className={styles.features} aria-label="Primeiros passos">
            <li aria-current="step">
              <span className={styles.icon}><KeyRound size={19} strokeWidth={1.75} aria-hidden /></span>
              <div><h3>Conta de proprietário</h3><p>Defina o e-mail e a senha do primeiro acesso.</p></div>
            </li>
            <li>
              <span className={styles.icon}><BookOpen size={19} strokeWidth={1.75} aria-hidden /></span>
              <div><h3>Guia de início</h3><p>Depois de entrar, siga as orientações para configurar o CRM.</p></div>
            </li>
          </ol>
        </div>
      </section>
    </main>
  );
}
