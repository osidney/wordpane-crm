import { redirect } from "next/navigation";
import { BookOpen, KeyRound } from "lucide-react";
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
    <main className="grid min-h-svh place-items-center bg-subtle px-4 py-6 sm:p-8">
      <div className="w-full max-w-5xl overflow-hidden rounded-2xl border bg-card shadow-sm">
        <header className="crm-panel-heading border-b px-5 py-3.5 sm:px-6">
          <BrandLogo branding={branding} />
        </header>

        <div className="grid gap-4 p-3 sm:p-5 md:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1fr)] md:gap-7">
          <section className="flex flex-col justify-between gap-5 rounded-xl border bg-subtle p-4 sm:p-6">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Instale seu CRM</h1>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-text-2">
                Crie a primeira conta para administrar o CRM da sua empresa.
              </p>
            </div>

            <ol className="space-y-4">
              <li className="flex items-center gap-3" aria-current="step">
                <KeyRound aria-hidden className="size-5 shrink-0 text-brand-text" />
                <div>
                  <p className="text-xs text-text-2">Agora</p>
                  <p className="font-semibold">Conta do proprietário</p>
                </div>
              </li>
              <li className="flex items-center gap-3">
                <BookOpen aria-hidden className="size-5 shrink-0 text-brand-text" />
                <div>
                  <p className="text-xs text-text-2">Após a instalação</p>
                  <p className="font-semibold">Guia de início</p>
                </div>
              </li>
            </ol>
          </section>

          <div className="min-w-0 px-2 py-2 sm:p-4 md:py-6 md:pr-6">
            <RegisterForm installing requiresCode={Boolean(process.env.SETUP_TOKEN)} />
          </div>
        </div>
      </div>
    </main>
  );
}
