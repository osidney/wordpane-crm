import Link from "next/link";
import { ChevronLeft, ChevronRight, ExternalLink, GitBranch, Instagram, MessageCircle, Plus, Send } from "lucide-react";
import { notFound } from "next/navigation";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { buttonVariants } from "@/components/ui/button";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { canManageInstagramAutomations, instagramConnectionKey, listInstagramRules, listInstagramStages } from "@/server/instagram/automation-store";
import { InstagramActionButton, InstagramPublicReply } from "./actions";
import { InstagramAutomationBuilder } from "./builder";

const base = "/settings/modules/instagram_automations";
const validTabs = { regras: "Automações", comentarios: "Comentários", resultados: "Resultados" };
const formatDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
});
const pageSize = 15;
const statusName: Record<string, string> = {
  observed: "Recebido", processing: "Em execução", completed: "Concluído", failed: "Falhou",
  sent: "Resposta pública enviada", sending: "Resposta em andamento", uncertain: "Resposta sem confirmação",
  created: "Oportunidade criada", moved: "Etapa atualizada", already_there: "Já estava na etapa",
  stage_missing: "Etapa indisponível", stage_skipped: "Etapa preservada",
};
type Activity = {
  id: string; kind: string; state: string; post_id: string | null; person_name: string | null; text: string;
  received_at: Date; lead_id: string | null; funnel_result: string | null; direct_sent_at: Date | null;
  public_status: string | null; detail: string | null; rule_name: string | null; connection_key: string; stale: boolean;
};

export async function InstagramAutomationWorkspace({ actor, search }: {
  actor: SessionContext;
  search: { guia?: string; regra?: string; busca?: string; pagina?: string };
}) {
  if (!canManageInstagramAutomations(actor)) notFound();
  const org = actor.organizationId;
  const tab = search.guia === "comentarios" || search.guia === "resultados" ? search.guia : "regras";
  const [credentials, rules] = await Promise.all([getInstagramCredentialsByOrg(org), listInstagramRules(org)]);
  const connection = credentials?.status === "connected" ? instagramConnectionKey(credentials) : null;
  const editing = tab === "regras" && search.regra;
  if (editing) {
    const rule = editing === "nova" ? undefined : rules.find(item => item.id === editing);
    if (editing !== "nova" && !rule) notFound();
    return <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={base} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft size={16} aria-hidden /> Voltar para automações</Link>
        <span className="text-sm text-muted-foreground">{credentials?.username ? "@" + credentials.username : null} {credentials?.source === "zernio" ? "· Zernio" : "· Meta oficial"}</span>
      </div>
      <h2 className="text-xl font-semibold">{rule ? "Editar automação" : "Nova automação"}</h2>
      {connection && (!rule || rule.connection_key === connection)
        ? <InstagramAutomationBuilder base={base} rule={rule} stages={await listInstagramStages(org)} connection={connection} />
        : <p className="rounded-xl border bg-card p-4 text-sm">Esta regra precisa da conta de Instagram usada quando foi criada.</p>}
    </div>;
  }

  const page = Math.min(1000, Math.max(1, Math.floor(Number(search.pagina) || 1)));
  const q = search.busca?.trim().slice(0, 100) ?? "";
  const href = (next: number) => base + "?" + new URLSearchParams({ guia: tab, pagina: String(next), ...(q ? { busca: q } : {}) });
  const sql = getSql();
  const entries = tab === "regras" ? [] : await sql<Activity[]>`select
      e.id,e.kind,e.state,e.post_id,e.person_name,e.text,e.received_at,e.lead_id,e.funnel_result,
      e.direct_sent_at,e.public_status,e.detail,e.connection_key,r.name rule_name,
      coalesce(e.started_at < now() - interval '2 minutes',false) stale
    from instagram_automation_event e left join instagram_automation r on r.id=e.automation_id and r.organization_id=e.organization_id
    where e.organization_id=${org} and (${tab} <> 'comentarios' or e.kind='comment')
      and (${tab} <> 'resultados' or e.automation_id is not null)
      and (${q}='' or position(lower(${q}) in lower(concat_ws(' ',e.person_name,e.text,e.post_id,r.name)))>0)
    order by e.received_at desc,e.id desc limit ${pageSize + 1} offset ${(page - 1) * pageSize}`;
  const [stats] = tab === "resultados" ? await sql`select
      count(*) filter(where kind='comment') matched,
      count(*) filter(where direct_sent_at is not null) direct,
      count(*) filter(where public_status='sent') replies,
      count(*) filter(where funnel_result in ('created','moved')) funnel,
      count(*) filter(where state='failed' or (state='processing' and started_at < now() - interval '2 minutes')) errors
    from instagram_automation_event where organization_id=${org} and automation_id is not null` : [];
  const stages = tab === "regras" && rules.length ? await listInstagramStages(org) : [];

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Instagram size={19} aria-hidden /></span>
        <div><p className="font-semibold">{credentials?.username ? "@" + credentials.username : "Conta de Instagram"}</p>
          <p className="text-sm text-muted-foreground">{connection ? credentials?.source === "zernio" ? "Conectada pela Zernio" : "Conectada pela Meta oficial" : "Conexão indisponível"}</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/settings/instagram" className={buttonVariants({ variant: "outline", size: "sm" })}>Configurar conta <ExternalLink size={14} aria-hidden /></Link>
        {connection && <InstagramActionButton action={{ action: "sync" }} label="Sincronizar comentários" success="Inscrição de comentários atualizada." />}
      </div>
    </div>
    <nav aria-label="Automações de Instagram" className="flex flex-wrap gap-1 rounded-2xl border bg-muted p-1.5">
      {Object.entries(validTabs).map(([key, label]) => <Link key={key} href={base + "?guia=" + key}
        aria-current={key === tab ? "page" : undefined}
        className={buttonVariants({ variant: key === tab ? "outline" : "ghost", size: "sm" })}>{label}</Link>)}
    </nav>
    {tab === "regras" ? <section className="overflow-hidden rounded-2xl border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/60 px-5 py-4">
        <h2 className="font-semibold">Regras cadastradas</h2>
        {connection && <Link href={base + "?regra=nova"} className={buttonVariants({ size: "sm" })}><Plus size={16} aria-hidden /> Nova automação</Link>}
      </header>
      {!rules.length && <p className="p-5 text-sm text-muted-foreground">Crie uma regra para enviar detalhes por Direct e registrar o interesse no funil.</p>}
      <ul className="divide-y">{rules.map(rule => {
        const stage = stages.find(item => rule.settings.entryStageId === item.id);
        const current = connection === rule.connection_key;
        return <li key={rule.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0 grow">
            {current ? <Link href={base + "?regra=" + rule.id} className="break-words font-semibold text-primary hover:underline">{rule.name}</Link> : <p className="break-words font-semibold">{rule.name}</p>}
            <p className="mt-1 flex flex-wrap gap-x-2 text-sm text-muted-foreground"><span>{rule.settings.keywords.join(", ")}</span><span>·</span><span>{stage ? stage.funnel + " / " + stage.name : "Etapa indisponível"}</span></p>
          </div>
          <span className={rule.active_since && current ? "rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary" : "rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground"}>{!current ? "Outra conexão" : rule.active_since ? "Ativa" : "Pausada"}</span>
          {(current || rule.active_since) && <InstagramActionButton action={{ action: "toggle", id: rule.id, enabled: !rule.active_since }}
            label={rule.active_since ? "Pausar" : "Ativar"} success={rule.active_since ? "Regra pausada." : "Regra ativa."} />}
        </li>;
      })}</ul>
    </section> : <>
      {stats && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{[
        ["Comentários com regra", stats.matched], ["Directs enviados", stats.direct], ["Respostas públicas", stats.replies],
        ["Ações no funil", stats.funnel], ["Falhas ou sem confirmação", stats.errors],
      ].map(([label, total]) => <div key={label} className="rounded-xl border bg-card p-4"><p className="text-2xl font-bold tabular-nums">{String(total)}</p><p className="text-sm text-muted-foreground">{label}</p></div>)}</div>}
      <section className="min-w-0 overflow-hidden rounded-2xl border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/60 px-5 py-4">
          <h2 className="font-semibold">{tab === "comentarios" ? "Comentários recebidos" : "Histórico das automações"}</h2>
          <form action={base} className="flex flex-wrap gap-2">
            <input type="hidden" name="guia" value={tab} />
            <input name="busca" aria-label="Buscar por texto, autor ou publicação" placeholder="Buscar no histórico" maxLength={100} defaultValue={q} className="rounded-xl border border-input bg-background px-3 py-1.5 text-sm" />
            <button className={buttonVariants({ variant: "outline", size: "sm" })}>Buscar</button>
          </form>
        </header>
        {!entries.length && <p className="p-5 text-sm text-muted-foreground">{q ? "Nenhum resultado para a busca." : "Os eventos aparecem aqui depois que o CRM recebe os webhooks."}</p>}
        <ul className="divide-y">{entries.slice(0, pageSize).map(item => <li key={item.id} className="min-w-0 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">{item.kind === "comment" ? <MessageCircle size={16} aria-hidden /> : <Send size={16} aria-hidden />}
              {item.person_name || "Pessoa no Instagram"}</p>
            <time dateTime={item.received_at.toISOString()} className="text-xs text-muted-foreground">{formatDate.format(item.received_at)}</time>
          </div>
          <p className="my-2 whitespace-pre-wrap break-words text-sm">{item.text}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {item.rule_name && <span>{item.rule_name}</span>}
            {item.post_id && <span>Publicação {item.post_id}</span>}
            <span>{item.state === "processing" && item.stale ? "Execução sem confirmação" : statusName[item.state]}</span>
            {item.direct_sent_at && <span>Direct enviado</span>}
            {item.public_status && <span>{statusName[item.public_status] ?? "Resposta pública recusada"}</span>}
            {item.funnel_result && <span>{statusName[item.funnel_result]}</span>}
            {item.lead_id && <Link href={"/pipeline?oferta=" + encodeURIComponent(item.lead_id)} className="inline-flex items-center gap-1 text-primary"><GitBranch size={14} aria-hidden /> Abrir negociação</Link>}
          </div>
          {item.detail && <p className="mt-2 text-sm text-muted-foreground">{item.detail}</p>}
          {tab === "comentarios" && item.connection_key === connection && item.state !== "processing" &&
            (!item.public_status || item.public_status === "failed") && <InstagramPublicReply id={item.id} />}
        </li>)}</ul>
        {(page > 1 || entries.length > pageSize) && <footer className="flex justify-end gap-2 border-t p-3">
          {page > 1 && <Link href={href(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft size={15} aria-hidden /> Anterior</Link>}
          {entries.length > pageSize && <Link href={href(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Próxima <ChevronRight size={15} aria-hidden /></Link>}
        </footer>}
      </section>
    </>}
  </div>;
}
