import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  History,
  Layers,
  ListChecks,
  Mail,
  MessagesSquare,
  Palette,
  Users,
  Workflow,
} from "lucide-react";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { CHANNEL_LABEL } from "@/lib/channels";
import { wameSettingsHref } from "@/lib/settings-navigation";
import { getSql } from "@/lib/db";
import { modulesFor } from "@/server/modules/catalog";
import { channelsStatus } from "@/server/channels/status";
import { wameSettingsAccess } from "./wame/access";
import { smtpEnabled } from "@/server/mail/smtp";
import { activity, readPreference, loginTheme } from "@/server/settings/center";
import { isBrandingManaged } from "@/server/branding";
import s from "@/components/settings/center.module.css";
import { ChannelBadge } from "@/components/channel-badge";
export default async function Overview() {
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role)) redirect("/settings/whatsapp");
  const org = session.organizationId;
  const wame = wameSettingsAccess(session);
  const managedBrand = await isBrandingManaged();
  const [mods, status, smtp, company, login, log, [counts]] = await Promise.all(
    [
      modulesFor(org),
      channelsStatus(org).catch(() => null),
      smtpEnabled(org),
      readPreference(org, "company"),
      loginTheme(org),
      activity(org, 4),
      getSql()`select (select count(*) from member where organization_id=${org})::int as members, (select count(*) from followup_rule where organization_id=${org} and active)::int as followups,(select count(*) from instagram_automation where organization_id=${org} and active_since is not null)::int as instagram,(select count(*) from birthday_settings where organization_id=${org} and spec->>'mode' in ('send','task','dashboard'))::int as birthdays`,
    ],
  );
  const connected = status?.filter((x) => x.connected),
    channels = wame || status?.some((x) => x.channel !== "whatsapp")
      ? "channels"
      : "whatsapp";
  const steps = [
    {
      icon: Building2,
      title: "Cadastrar empresa",
      hint: "Complete os dados comerciais.",
      href: "company",
      ok:
        company.data?.section === "company" &&
        !!(company.data.value.trade || company.data.value.legal),
    },
    {
      icon: MessagesSquare,
      title: "Conectar um canal",
      hint: "Receba mensagens na caixa de entrada.",
      href: channels,
      ok: !!connected?.length,
    },
    {
      icon: Mail,
      title: "Conectar e-mail do CRM",
      hint: "Envie convites e links de recuperação.",
      href: "smtp",
      ok: smtp,
    },
    {
      icon: Palette,
      title: "Personalizar tela de login",
      hint: "Aplique sua marca à tela de acesso.",
      href: "branding?aba=login",
      ok: !!login,
    },
    {
      icon: Users,
      title: "Adicionar equipe",
      hint: "Convide quem vai trabalhar no CRM.",
      href: "team",
      ok: Number(counts?.members) > 1,
    },
  ].filter(
    (x) =>
      (session.role === "owner" || !["smtp", "branding?aba=login"].includes(x.href)) &&
      !(managedBrand && x.href === "branding?aba=login"),
  );
  const pending = steps.filter((x) => !x.ok),
    done = steps.length - pending.length,
    pct = Math.round((100 * done) / steps.length);
  const metrics = [
    {
      Icon: MessagesSquare,
      label: "Canais conectados",
      n: connected?.length ?? "—",
      href: channels,
    },
    {
      Icon: Users,
      label: "Pessoas na equipe",
      n: counts?.members,
      href: "team",
    },
    {
      Icon: Layers,
      label: "Módulos ativos",
      n: mods.filter((m) => m.active).length,
      href: "modules",
    },
    {
      Icon: Workflow,
      label: "Automações ativas",
      n:
        (mods.some((m) => m.id === "instagram_automations" && m.active)
          ? Number(counts?.instagram)
          : 0) +
        (mods.some((m) => m.id === "followup" && m.active)
          ? Number(counts?.followups)
          : 0) +
        Number(counts?.birthdays),
      href: "rules",
    },
  ];
  return (
    <main className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Visão geral</h1>
          <p>Acompanhe a configuração e o funcionamento do seu CRM.</p>
        </div>
        <Link className={s.btn} href="/settings/modules">
          <Layers size={16} />
          Gerenciar módulos
        </Link>
      </header>
      <div className={s.hero}>
        <div
          className={s.ring}
          style={{
            background: "conic-gradient(#73eda9 " + pct + "%,#ffffff23 0)",
          }}
        >
          <b>{pct}%</b>
        </div>
        <div className={s.grow}>
          <small>CONFIGURAÇÃO DA EMPRESA</small>
          <h2>
            {pending.length === 0
              ? "Configuração concluída"
              : pending.length === 1
                ? "Falta um ajuste para concluir"
                : "Faltam " + pending.length + " ajustes para concluir"}
          </h2>
          <p>
            {done} de {steps.length} etapas concluídas. Este progresso acompanha a empresa e a equipe. Para configurar o atendimento, abra o Guia de início.
          </p>
        </div>
        <a className={s.btn} href="#checklist">
          Ver checklist <ArrowRight size={16} />
        </a>
      </div>
      <div className={s.four}>
        {metrics.map(({ Icon, n, label, href }) => (
          <Link key={label} className={s.metric} href={"/settings/" + href}>
            <span>
              <Icon size={17} />
              {label}
            </span>
            <b>{n}</b>
          </Link>
        ))}
      </div>
      <div className={s.two}>
        <section className={s.box} id="checklist">
          <h2>
            <ListChecks size={19} />
            Próximos passos <span className={s.tag}>{pending.length}</span>
          </h2>
          {pending.map(({ icon: Icon, title, hint, href }) => (
            <Link key={title} href={"/settings/" + href} className={s.row}>
              <span className={s.icon}>
                <Icon size={18} />
              </span>
              <div className={s.grow}>
                <b>{title}</b>
                <small>{hint}</small>
              </div>
              <ArrowRight size={16} />
            </Link>
          ))}
          {done > 0 && (
            <details>
              <summary>Etapas concluídas ({done})</summary>
              {steps
                .filter((x) => x.ok)
                .map((x) => (
                  <Link
                    className={s.row}
                    key={x.href}
                    href={"/settings/" + x.href}
                  >
                    <CheckCircle2 size={16} />
                    {x.title}
                  </Link>
                ))}
            </details>
          )}
        </section>
        <section className={s.box}>
          <h2>
            <Activity size={18} />
            Status dos canais
          </h2>
          {status
            ?.filter((x) => x.connected || x.account)
            .map((x, i) => (
              <Link
                className={s.row}
                key={i}
                href={
                  x.source === "wame"
                    ? (wame === "manage" ? wameSettingsHref(x.accountKey) : "/settings/channels")
                    : "/settings/" + (x.source === "uazapi" ? "modules/uazapi" : x.channel)
                }
              >
                <ChannelBadge channel={x.channel} />
                <div className={s.grow}>
                  <b>{CHANNEL_LABEL[x.channel]}</b>
                  <small>
                    {x.account} · {x.source === "wame" ? "WAME" : x.source}
                  </small>
                </div>
                <span className={s.tag}>
                  {x.source === "wame" && !x.lastInboundAt && x.status !== "reconnect_required"
                    ? "Aguardando teste"
                    : x.connected ? "Conectado" : "Reconectar"}
                </span>
              </Link>
            ))}
          {!status?.some((x) => x.connected || x.account) && (
            <p>
              {status
                ? "Conecte seu primeiro canal."
                : "Não foi possível consultar os canais."}
            </p>
          )}
          <Link href={"/settings/" + channels} className={s.btn}>
            Ver canais <ArrowRight size={15} />
          </Link>
        </section>
      </div>
      <section className={s.box}>
        <h2>
          <History size={18} />
          Atividade recente
        </h2>
        {!log.length && <p>As alterações salvas na central aparecerão aqui.</p>}
        {log.map((x, i) => (
          <div className={s.row} key={i}>
            <b>{x.action}</b>
            <small>
              {x.name} ·{" "}
              {new Date(x.created_at).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              })}
            </small>
          </div>
        ))}
        <Link href="/settings/audit" className={s.btn}>
          Ver histórico
        </Link>
      </section>
    </main>
  );
}
