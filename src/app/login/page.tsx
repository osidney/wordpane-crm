import { MessagesSquare } from "lucide-react";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-mark";
import LoginForm from "@/components/login-form";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { productName } from "@/lib/channels";
import { needsInstallation } from "@/server/auth/registration";
import { getBranding } from "@/server/branding";
import { enabledChannels } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await needsInstallation()) redirect("/instalar");
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);

  return (
    <main className="grid min-h-svh place-items-center bg-subtle px-4 py-6 sm:p-8">
      <div className="w-full max-w-5xl overflow-hidden rounded-3xl border bg-card shadow-sm">
        <header className="border-b px-5 py-5 sm:px-8">
          <BrandLogo branding={branding} />
        </header>
        <div className="grid gap-5 p-3 sm:p-5 md:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1fr)] md:gap-7">
          <div className="relative isolate flex flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-primary p-5 text-primary-foreground sm:p-7 md:min-h-80 md:p-8">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 -z-10 opacity-20"
              style={{ backgroundImage: "var(--chat-dibujos)", backgroundSize: "24rem" }}
            />
            <MessagesSquare aria-hidden strokeWidth={1.5} className="size-7 sm:size-9" />
            <div>
              <p className="text-2xl font-semibold tracking-tight sm:text-4xl">{productName([...enabledChannels()])}</p>
            </div>
          </div>
          <div className="min-w-0 self-center px-2 py-2 sm:p-4 md:py-6 md:pr-6">
            <LoginForm allowRegistration={process.env.ALLOW_SIGNUP === "true"} />
          </div>
        </div>
      </div>
    </main>
  );
}
