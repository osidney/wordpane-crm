import { CalendarDays, Columns3, MessagesSquare } from "lucide-react";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-mark";
import LoginForm from "@/components/login-form";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { needsInstallation } from "@/server/auth/registration";
import { getBranding } from "@/server/branding";
import { agendaEnabled } from "@/server/agenda/flag";
import styles from "./login.module.css";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await needsInstallation()) redirect("/instalar");
  const branding = await getBranding().catch(() => DEFAULT_BRANDING);
  const features = [
    { icon: MessagesSquare, title: "Caixa de entrada", description: "Responda aos clientes e acompanhe o histórico de cada conversa." },
    { icon: Columns3, title: "Pipeline de vendas", description: "Veja em que etapa está cada negociação e combine a próxima ação." },
  ];
  if (agendaEnabled()) {
    features.push({ icon: CalendarDays, title: "Agenda da equipe", description: "Consulte reuniões, mensagens agendadas e vencimentos do dia." });
  }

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
        <div className={styles.card}><LoginForm allowRegistration={process.env.ALLOW_SIGNUP === "true"} /></div>
      </div>
    </main>
  );
}
