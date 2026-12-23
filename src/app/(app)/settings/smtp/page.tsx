import { Mail } from "lucide-react";
import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { SmtpClient } from "@/components/settings/smtp-client";
import { TechnicalHero } from "@/components/settings/technical-heading";
import styles from "@/components/settings/technical-settings.module.css";
import { getBranding } from "@/server/branding";
import { smtpSettings } from "@/server/mail/smtp";
import { systemTemplates, renderAccountEmail } from "@/server/mail/templates";

export default async function SmtpPage() {
  const session = await getSessionOrNull();
  if (session?.role !== "owner") notFound();
  const [branding, settings] = await Promise.all([getBranding(session.organizationId), smtpSettings(session.organizationId)]);
  const previews = (Object.keys(systemTemplates) as (keyof typeof systemTemplates)[]).map(kind => ({
    id: kind, label: systemTemplates[kind],
    group: kind.startsWith("academy") ? "Cursos" : kind.startsWith("portal") ? "Portal do cliente" : "Equipe",
    ...renderAccountEmail({
      kind, branding, name: "Mariana", url: "https://crm.example/" + (kind.startsWith("academy") ? "portal?guia=cursos" : kind.startsWith("portal") ? "portal" : kind==="welcome" ? "login" : "redefinir-senha"),
      logoUrl: "/api/branding/app-icon?size=192",
      code: kind.endsWith("Code") ? "482916" : undefined,
    }),
  }));
  const initial = settings ? {
    enabled: settings.enabled, pinLoginEnabled: settings.pinLoginEnabled,
    host: settings.host, port: settings.port, security: settings.security,
    username: settings.username, fromEmail: settings.fromEmail, replyTo: settings.replyTo, hasPassword: !!settings.password,
  } : null;

  return <div className={styles.page}>
    <TechnicalHero title="E-mails do CRM" icon={Mail}
      description="Configure os envios da conta e as opções de acesso por e-mail." />
    <SmtpClient initial={initial} previews={previews} />
  </div>;
}
