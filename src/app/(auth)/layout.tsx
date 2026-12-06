import { DEFAULT_BRANDING } from "@/lib/branding";
import { getBranding } from "@/server/branding";
import { enabledChannels } from "@/server/channels/enabled";
import { productName } from "@/lib/channels";
import { BrandLogo } from "@/components/brand-mark";

export default async function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);
  return (
    <main className="relative flex min-h-svh items-center justify-center overflow-x-hidden bg-subtle p-4 sm:p-6">
      <div className="brand-grid absolute inset-0" aria-hidden />
      <div className="brand-glow brand-glow-a" aria-hidden />
      <div className="brand-glow brand-glow-b" aria-hidden />

      <div className="relative w-full max-w-lg">
        <div className="mb-4 flex flex-col items-center gap-2.5 text-center">
          <BrandLogo branding={branding} size="lg" />
          <h1 className="sr-only">{branding.name}</h1>
          <p className="text-sm text-text-3">
            {productName([...enabledChannels()])} com agente de IA
          </p>
        </div>
        {children}
      </div>
    </main>
  );
}
