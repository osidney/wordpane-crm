import {LoginSurface} from "@/components/settings/login-surface"
import {loginTheme} from "@/server/settings/center"
import {getBrandingContext} from "@/server/branding"
import { CalendarDays, FileText, ListChecks, Mail, Megaphone, MessagesSquare, Radar, ReceiptText } from "lucide-react";
import { BrandLogo } from "@/components/brand-mark";
import { DEFAULT_BRANDING, type Branding } from "@/lib/branding";
import { getBranding } from "@/server/branding";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import styles from "./login.module.css";

export default async function AccessLayout({ children, brand }: { children: React.ReactNode; brand?: Branding }) {
  const branding = brand ?? await getBranding().catch(() => DEFAULT_BRANDING);
  const ctx=await getBrandingContext().catch(()=>null)
  const theme=ctx?.organizationId?await loginTheme(ctx.organizationId).catch(()=>null):null
  if(theme)return <main><LoginSurface theme={theme} brand={branding}>{children}</LoginSurface></main>
  const finance = asaasEnabled();
  const calendar = agendaEnabled();
  const features = [
    { icon: MessagesSquare, title: "Atendimento multicanal", description: "Reúna WhatsApp e redes sociais com notas internas e transcrição de áudio." },
    { icon: Radar, title: "Prospecção e Funis de vendas", description: "Encontre empresas, complete fichas e acompanhe oportunidades por funil." },
    { icon: Mail, title: "Caixa de e-mail", description: "Gerencie contas e transforme mensagens em tarefas ou negociações." },
    { icon: Megaphone, title: "Campanhas de WhatsApp", description: "Programe envios por horário e compare variações de mensagem." },
    { icon: finance ? ReceiptText : FileText, title: finance ? "Propostas e financeiro" : "Propostas comerciais",
      description: finance ? "Envie propostas com link e PDF, acompanhe aceites, cobranças e assinaturas." : "Envie propostas com link e PDF e acompanhe o aceite do cliente." },
    { icon: calendar ? CalendarDays : ListChecks, title: calendar ? "Agenda e tarefas" : "Tarefas e Meu dia",
      description: calendar ? "Organize reuniões, lembretes, tarefas e próximas ações em Meu dia." : "Delegue tarefas e planeje as próximas ações da equipe." },
  ];

  return (
    <main className={styles.page}>
      <div aria-hidden className={styles.brandSurface} />
      <header className={styles.brand}><BrandLogo branding={branding} size="lg" /></header>
      <div className={styles.access}>
        {children}
      </div>
      <section className={styles.intro} aria-labelledby="crm-overview">
        <div className={styles.content}>
          <h2 id="crm-overview">Do primeiro contato ao fechamento da venda.</h2>
          <p className={styles.overview}>Atenda clientes, organize a rotina da equipe e acompanhe cada negociação no mesmo CRM.</p>
          <ul className={styles.features}>
            {features.map(({ icon: Icon, title, description }) => (
              <li key={title}>
                <span className={styles.icon}><Icon size={19} strokeWidth={1.75} aria-hidden /></span>
                <div><h3>{title}</h3><p>{description}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
