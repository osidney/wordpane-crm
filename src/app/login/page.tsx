import { CalendarDays, FileText, ListChecks, Mail, Megaphone, MessagesSquare, Radar, ReceiptText } from "lucide-react";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-mark";
import LoginForm from "@/components/login-form";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { needsInstallation } from "@/server/auth/registration";
import { smtpEnabled } from "@/server/mail/smtp";
import { getBrandingContext } from "@/server/branding";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import styles from "./login.module.css";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await needsInstallation()) redirect("/instalar");
  const { branding, organizationId } = await getBrandingContext().catch(() => ({ branding: DEFAULT_BRANDING, organizationId: null }));
  const canRecover = organizationId ? await smtpEnabled(organizationId) : false;
  const finance = asaasEnabled();
  const calendar = agendaEnabled();
  const features = [
    { icon: MessagesSquare, title: "Atendimento multicanal", description: "Reúna WhatsApp e redes sociais com notas internas e transcrição de áudio." },
    { icon: Radar, title: "Prospecção e Pipeline", description: "Encontre empresas, complete fichas e acompanhe oportunidades por funil." },
    { icon: Mail, title: "Caixa de e-mail", description: "Gerencie contas e transforme mensagens em tarefas ou negociações." },
    { icon: Megaphone, title: "Campanhas de WhatsApp", description: "Programe envios por horário e compare variações de mensagem." },
    { icon: finance ? ReceiptText : FileText, title: finance ? "Propostas e financeiro" : "Propostas comerciais",
      description: finance ? "Envie propostas com link e PDF, acompanhe aceites, cobranças e assinaturas." : "Envie propostas com link e PDF e acompanhe o aceite do cliente." },
    { icon: calendar ? CalendarDays : ListChecks, title: calendar ? "Agenda e tarefas" : "Tarefas e Meu dia",
      description: calendar ? "Organize reuniões, lembretes, tarefas e próximas ações em Meu dia." : "Delegue tarefas e planeje as próximas ações da equipe." },
  ];

  return (
    <main className={styles.page}>
      <div aria-hidden className="brand-grid pointer-events-none absolute inset-0" />
      <div aria-hidden className="brand-glow brand-glow-a" />
      <div aria-hidden className="brand-glow brand-glow-b" />
      <div className={styles.layout}>
        <header className={styles.brand}><BrandLogo branding={branding} size="lg" /></header>
        <LoginForm canRecover={canRecover} allowRegistration={process.env.ALLOW_SIGNUP === "true"} />
        <section className={`${styles.intro} crm-brand-band`} aria-labelledby="crm-overview">
          <h2 id="crm-overview">Do primeiro contato ao fechamento da venda.</h2>
          <p className={`${styles.overview} crm-band-muted`}>Atenda clientes, organize a rotina da equipe e acompanhe cada negociação no mesmo CRM.</p>
          <ul className={styles.features}>
            {features.map(({ icon: Icon, title, description }) => (
              <li key={title}>
                <span className={`${styles.icon} crm-band-icon`}><Icon size={19} strokeWidth={1.75} aria-hidden /></span>
                <div><h3>{title}</h3><p className="crm-band-muted">{description}</p></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
