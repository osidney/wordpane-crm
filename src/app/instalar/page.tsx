import { redirect } from "next/navigation";
import { BookOpen, KeyRound, Settings2 } from "lucide-react";
import { BrandLogo } from "@/components/brand-mark";
import RegisterForm from "@/components/register-form";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { needsInstallation } from "@/server/auth/registration";
import { getBranding } from "@/server/branding";

export const dynamic = "force-dynamic";

export default async function InstallPage() {
  if (!(await needsInstallation())) redirect("/login");
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);

  return (
    <main className="relative grid min-h-svh place-items-center overflow-hidden bg-subtle px-4 py-6 sm:p-8">
      <div className="brand-grid pointer-events-none absolute inset-0" aria-hidden />
      <div className="brand-glow brand-glow-a" aria-hidden />
      <div className="brand-glow brand-glow-b" aria-hidden />
      <div className="relative w-full max-w-5xl">
        <header className="mb-4 sm:mb-5">
          <BrandLogo branding={branding} />
        </header>

        <div className="grid items-start gap-4 md:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1fr)] md:gap-5">
          <section className="crm-brand-band flex flex-col gap-5 rounded-[1.35rem] p-5 sm:gap-8 sm:p-8">
            <div>
              <span className="crm-band-icon mb-3 inline-grid size-10 place-items-center rounded-xl">
                <Settings2 className="size-5" aria-hidden />
              </span>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Instale seu CRM</h1>
              <p className="mt-2 max-w-sm text-sm leading-relaxed crm-band-muted">
                Crie a primeira conta para administrar o CRM da sua empresa.
              </p>
            </div>

            <ol className="grid gap-2.5">
              <li className="flex items-center gap-3 rounded-xl border border-white/20 bg-white/5 p-3" aria-current="step">
                <span className="crm-band-icon inline-grid size-8 shrink-0 place-items-center rounded-lg">
                  <KeyRound aria-hidden className="size-4" />
                </span>
                <div>
                  <p className="crm-band-muted text-xs">Agora</p>
                  <p className="font-semibold">Conta do proprietário</p>
                </div>
              </li>
              <li className="flex items-center gap-3 rounded-xl border border-white/20 bg-white/5 p-3">
                <span className="crm-band-icon inline-grid size-8 shrink-0 place-items-center rounded-lg">
                  <BookOpen aria-hidden className="size-4" />
                </span>
                <div>
                  <p className="crm-band-muted text-xs">Após a instalação</p>
                  <p className="font-semibold">Guia de início</p>
                </div>
              </li>
            </ol>
          </section>

          <div className="crm-card min-w-0 rounded-[1.35rem] border bg-card p-5 sm:p-7">
            <RegisterForm installing requiresCode={Boolean(process.env.SETUP_TOKEN)} />
          </div>
        </div>
      </div>
    </main>
  );
}
