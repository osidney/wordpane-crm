import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { Download, BellRing, QrCode, Smartphone } from "lucide-react";
import { PushPreferences } from "@/components/settings/pwa-push";
import { InstallGuide } from "@/components/pwa";
import { PageHeader } from "@/components/ui/page-header";
import { CopyAddress } from "@/components/settings/app-controls";
import { PersonalSessions } from "@/components/settings/personal-sessions";
import { CustomizationHeading } from "@/components/settings/customization-heading";
import styles from "@/components/settings/customization.module.css";
import { getEnv } from "@/lib/env";
import { getSessionOrNull } from "@/lib/auth/session";
import { getBranding } from "@/server/branding";
import { installationOrigin } from "@/lib/app-installation";
import { appIconHref } from "@/lib/pwa";

export const dynamic = "force-dynamic";

export default async function Apps() {
  const user = await getSessionOrNull();
  if (!user) notFound();
  const branding = await getBranding(user.organizationId);
  const origin = installationOrigin(getEnv().APP_BASE_URL);
  const qr =
    origin && (await QRCode.toDataURL(origin, { width: 360, margin: 4 }));
  return (
    <div className={styles.page}>
      <PageHeader
        variant="featured"
        icon={Smartphone}
        title="Instalar CRM"
        description="Abra o CRM direto pelo ícone no celular ou no computador."
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <section className={styles.panel}>
            <CustomizationHeading
              title="Instalar pelo navegador"
              icon={Download}
            />
            <div className={styles.body}>
              <div className="flex items-center gap-3 rounded-xl border bg-subtle p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  width={48}
                  height={48}
                  alt="Ícone do aplicativo"
                  src={appIconHref(branding, 192)}
                  className="rounded-xl"
                />
                <div className="min-w-0">
                  <strong className="break-words text-sm">
                    {branding.name}
                  </strong>
                  <p className="flex items-center gap-2 text-xs text-text-2">
                    <span
                      className="size-3 rounded-full border"
                      style={{ backgroundColor: branding.accent }}
                    />
                    {branding.accent}
                  </p>
                </div>
              </div>
              <InstallGuide />
            </div>
          </section>
          <section className={styles.panel}>
            <CustomizationHeading
              title="Avisos em segundo plano"
              icon={BellRing}
            />
            <div className={styles.body}>
              <PushPreferences />
            </div>
          </section>
        </div>
        <div className={styles.stack}>
          <section className={styles.panel}>
            <CustomizationHeading
              title="Abrir em outro dispositivo"
              icon={QrCode}
            />
            <div className={styles.body}>
              {origin && qr ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    width={180}
                    height={180}
                    className="mx-auto max-w-full rounded-xl"
                    src={qr}
                    alt="Código QR com o endereço desta instalação"
                  />
                  <p className="select-all break-all text-center text-sm font-semibold">
                    {origin}
                  </p>
                  <p className={styles.hint}>
                    Escaneie com a câmera do celular. O código contém apenas o
                    endereço do CRM. Faça login no dispositivo para acessar sua
                    conta.
                  </p>
                  <CopyAddress origin={origin} />
                </>
              ) : (
                <p className={styles.hint}>
                  Para mostrar o endereço e o código QR, configure o CRM com um
                  domínio HTTPS acessível em outros dispositivos.
                </p>
              )}
            </div>
          </section>
          <PersonalSessions user={user} />
        </div>
      </div>
    </div>
  );
}
