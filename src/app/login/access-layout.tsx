import { LoginSurface } from "@/components/settings/login-surface";
import { loginTheme } from "@/server/settings/center";
import { getBrandingContext } from "@/server/branding";
import { DEFAULT_BRANDING, type Branding } from "@/lib/branding";
import { newLogin, type LoginTheme } from "@/lib/settings-center";

export default async function AccessLayout({
  children,
  brand,
  theme,
}: {
  children: React.ReactNode;
  brand?: Branding;
  theme?: LoginTheme;
}) {
  const ctx =
    brand && theme ? null : await getBrandingContext().catch(() => null);
  const branding = brand ?? ctx?.branding ?? DEFAULT_BRANDING;
  const selected =
    theme ??
    (ctx?.organizationId
      ? await loginTheme(ctx.organizationId).catch(() => null)
      : null);
  return (
    <main>
      <LoginSurface
        theme={selected ?? newLogin(branding.accent)}
        brand={branding}
      >
        {children}
      </LoginSurface>
    </main>
  );
}
