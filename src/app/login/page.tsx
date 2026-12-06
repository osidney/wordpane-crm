import { CalendarDays, Columns3, FileText, ListChecks, Megaphone, MessagesSquare, Radar, ReceiptText } from "lucide-react";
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
  const features = [
    { icon: MessagesSquare, title: "Caixa de entrada", description: "Converse com clientes, consulte o histórico e deixe notas para a equipe." },
    { icon: Radar, title: "Prospecção", description: "Encontre empresas, enriqueça suas fichas e escolha quem abordar." },
    { icon: Columns3, title: "Pipeline de vendas", description: "Acompanhe cada negociação e defina a próxima ação do responsável." },
    { icon: Megaphone, title: "Campanhas de WhatsApp", description: "Selecione os contatos, programe os envios e compare variações de mensagem." },
    { icon: FileText, title: "Propostas comerciais", description: "Envie o link e o PDF com sua marca e acompanhe o aceite do cliente." },
    ...(asaasEnabled() ? [{ icon: ReceiptText, title: "Financeiro", description: "Acompanhe cobranças avulsas, assinaturas e próximos vencimentos." }] : []),
    { icon: ListChecks, title: "Tarefas e Meu dia", description: "Delegue subtarefas e consulte suas ações de hoje e dos próximos dias." },
    ...(agendaEnabled() ? [{ icon: CalendarDays, title: "Agenda da equipe", description: "Organize reuniões, mensagens agendadas e lembretes de atendimento." }] : []),
  ];

  return (
    <main className={styles.page}>
      <div aria-hidden className="brand-grid pointer-events-none absolute inset-0" />
      <div aria-hidden className="brand-glow brand-glow-a" />
      <div aria-hidden className="brand-glow brand-glow-b" />
      <div className={styles.layout}>
        <header className={styles.brand}><BrandLogo branding={branding} size="lg" /></header>
        <section className={styles.intro} aria-labelledby="crm-overview">
          <h2 id="crm-overview">Atendimento e vendas <span>em um só lugar.</span></h2>
          <ul className={styles.features}>
            {features.map(({ icon: Icon, title, description }) => (
              <li key={title}>
                <span className={styles.icon}><Icon size={20} strokeWidth={1.7} aria-hidden /></span>
                <div><h3>{title}</h3><p>{description}</p></div>
              </li>
            ))}
          </ul>
        </section>
        <div className={`${styles.card} crm-panel-heading crm-card`}><LoginForm canRecover={canRecover} allowRegistration={process.env.ALLOW_SIGNUP === "true"} /></div>
      </div>
    </main>
  );
}
