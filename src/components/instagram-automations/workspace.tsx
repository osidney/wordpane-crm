import { Instagram } from "@/components/channel-icons";
import { StageBadge } from "@/components/pipeline/stage-badge";
import { Metric, MetricGrid } from "@/components/ui/metric";
import Link from "next/link";
import { ContactAvatar } from "@/components/avatar";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, ExternalLink, GitBranch, MessageCircle, PencilLine, Plus, Send, Workflow } from "lucide-react";
import { notFound } from "next/navigation";
import { getInstagramResults, instagramEventDate, instagramResultsQuery } from "@/server/instagram/automation-results";
import type { SessionContext } from "@/lib/auth/session";
import { buttonVariants } from "@/components/ui/button";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { canManageInstagramAutomations, instagramConnectionKey, listInstagramRules, listInstagramStages } from "@/server/instagram/automation-store";
import { InstagramCommentActions, InstagramActionButton, InstagramPublicReply } from "./actions";
import { InstagramAutomationBuilder } from "./builder";
import { InstagramImportComments, InstagramMediaLibrary, InstagramPublicationControls } from "./publications";
import { instagramPublicationPolicy, listInstagramStoryReplies } from "@/server/instagram/publications";

import { instagramWorkspaceHref as base } from "@/lib/instagram-automations";
const validTabs = { regras: "Automações", comentarios: "Comentários", resultados: "Resultados" };
const formatDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
});
const statusName: Record<string, string> = {
  observed: "Recebido", processing: "Em execução", completed: "Concluído", failed: "Falhou",
  sent: "Resposta pública enviada", sending: "Resposta em andamento", uncertain: "Resposta sem confirmação",
  created: "Oportunidade criada", moved: "Etapa atualizada", already_there: "Já estava na etapa",
  stage_missing: "Etapa indisponível", stage_skipped: "Etapa preservada",
};
export async function InstagramAutomationWorkspace({ actor, search }: {
  actor: SessionContext;
  search: Record<string, string | string[] | undefined>;
}) {
  if (!canManageInstagramAutomations(actor)) notFound();
  const org = actor.organizationId;
  const tab = search.guia === "comentarios" || search.guia === "resultados" ? search.guia : "regras";
  const [credentials, rules] = await Promise.all([getInstagramCredentialsByOrg(org), listInstagramRules(org)]);
  const connection = credentials?.status === "connected" ? instagramConnectionKey(credentials) : null;
  const editing = tab === "regras" && typeof search.regra === "string" && search.regra;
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

  const filters = instagramResultsQuery(tab === "comentarios" ? "comentarios" : "resultados", search);
  const story = tab === "comentarios" && search.midia === "stories";
  const mentions = story && search.mencoes === "1";
  const policyId = mentions ? "mentions" : filters.post;
  const activeCredentials = connection && credentials ? credentials : null;
  const [results, policy, storyReplies] = await Promise.all([
    tab === "regras" || story ? null : getInstagramResults(org, filters),
    tab === "comentarios" && activeCredentials && policyId ? instagramPublicationPolicy(activeCredentials, policyId) : null,
    story && activeCredentials ? listInstagramStoryReplies(activeCredentials, filters.post, mentions) : [],
  ]);
  const { entries = [], pageSize = 15, totals: stats, byRule = [] } = results ?? {};
  const { page, query: q } = filters;
  const href = (next: number) => base + "?" + new URLSearchParams({
    guia: tab, pagina: String(next), ...(q ? { busca: q } : {}),
    ...(tab === "resultados" ? { periodo: String(filters.days), engajamento: filters.engagement } : {}),
    ...(filters.rule ? { automacao: filters.rule } : {}),
    ...(filters.post ? { post: filters.post } : {}),
    ...(tab === "comentarios" && filters.publicReply !== "todos" ? { respostas: filters.publicReply } : {}),
  });
  const stages = tab === "regras" && rules.length ? await listInstagramStages(org) : [];

  const activity = <>
      {stats && <>
        <section className="overflow-hidden rounded-2xl border bg-card" aria-label="Resumo de desempenho">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-5 py-4">
            <h2 className="font-semibold">Resumo de desempenho</h2>
            <span className="text-xs font-medium text-text-2">Últimos {filters.days} dias</span>
          </header>
          <div className="p-4">
            <MetricGrid>
              <Metric icon={MessageCircle} label="Comentários que acionaram regras" value={stats.matched.toLocaleString("pt-BR")} />
              <Metric icon={Send} label="Pessoas contatadas no Direct" value={stats.contacted.toLocaleString("pt-BR")} />
              <Metric icon={Instagram} label="Pessoas que responderam" value={stats.replied.toLocaleString("pt-BR")} />
              <Metric icon={GitBranch} label="Oportunidades criadas" value={stats.opportunities.toLocaleString("pt-BR")} />
            </MetricGrid>
          </div>
          <details className="border-t px-5 py-3">
            <summary className="w-fit cursor-pointer text-sm font-medium text-primary">Ver outros indicadores</summary>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">{([
              ["Taxa de resposta", stats.contacted ? (stats.replied / stats.contacted).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 }) : "—"],
              ["Mensagens recebidas no Direct", stats.incoming], ["Respostas públicas enviadas", stats.public_replies],
              ["Directs automáticos enviados", stats.automatic_dms], ["Mudanças de etapa", stats.moved], ["Falhas ou sem confirmação", stats.errors],
            ] as const).map(([label, total]) => <div key={label} className="flex justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
              <dt>{label}</dt><dd className="font-semibold tabular-nums">{total.toLocaleString("pt-BR")}</dd>
            </div>)}</dl>
            <p className="mt-3 text-xs text-muted-foreground">Contabiliza respostas de até sete dias após o primeiro Direct da automação.</p>
          </details>
        </section>
        {byRule.length > 0 && <section className="overflow-hidden rounded-2xl border bg-card">
          <h2 className="border-b crm-panel-heading px-5 py-4 font-semibold">Desempenho por automação</h2>
          <ul className="divide-y">{byRule.map(rule => <li key={rule.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-5 py-3">
            <Link href={base + "?" + new URLSearchParams({ guia: "resultados", periodo: String(filters.days), automacao: rule.id })}
              className="break-words text-sm font-semibold text-primary hover:underline">{rule.name || "Automação"}</Link>
            <span className="text-sm text-muted-foreground">{rule.matched} comentários · {rule.contacted} pessoas contatadas · {rule.replied} responderam · {rule.opportunities} oportunidades</span>
          </li>)}</ul>
        </section>}
      </>}
      <section className="min-w-0 rounded-2xl border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border-b crm-panel-heading px-5 py-4">
          <h2 className="font-semibold">{tab === "comentarios" ? filters.post ? "Comentários da publicação" : "Comentários recebidos" : "Atividade das automações"}</h2>
          <form action={base} className="flex flex-wrap gap-2">
            <input type="hidden" name="guia" value={tab} />
            {filters.post && <input type="hidden" name="post" value={filters.post} />}
            {tab === "comentarios" && <select name="respostas" aria-label="Status da resposta" defaultValue={filters.publicReply}
              className="rounded-xl border border-input bg-background px-3 py-1.5 text-sm">
              <option value="todos">Todos os comentários</option><option value="pendentes">Aguardando resposta</option>
              <option value="respondidos">Respondidos</option>
            </select>}
            {tab === "resultados" && <>
              <select name="periodo" aria-label="Período" defaultValue={filters.days} className="rounded-xl border border-input bg-background px-3 py-1.5 text-sm">
                <option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option>
              </select>
              <select name="automacao" aria-label="Automação" defaultValue={filters.rule} className="rounded-xl border border-input bg-background px-3 py-1.5 text-sm">
                <option value="">Todas as automações</option>{rules.map(rule => <option key={rule.id} value={rule.id}>{rule.name}</option>)}
              </select>
              <select name="engajamento" aria-label="Engajamento" defaultValue={filters.engagement} className="rounded-xl border border-input bg-background px-3 py-1.5 text-sm">
                <option value="todos">Todos os contatos</option><option value="responderam">Responderam ao Direct</option><option value="sem-resposta">Receberam o Direct, sem resposta</option>
              </select>
            </>}
            <input name="busca" aria-label="Buscar por texto, autor ou publicação" placeholder="Buscar no histórico" maxLength={100} defaultValue={q} className="rounded-xl border border-input bg-background px-3 py-1.5 text-sm" />
            <button className={buttonVariants({ variant: "outline", size: "sm" })}>Buscar</button>
          </form>
        </header>
        {tab === "comentarios" && connection && filters.post && <div className="border-b px-4 py-3"><InstagramImportComments key={filters.post} post={filters.post} /></div>}
        {!entries.length && <p className="p-5 text-sm text-muted-foreground">{q || filters.publicReply !== "todos"
          ? "Nenhum registro encontrado com esses filtros."
          : tab === "comentarios" ? "Os comentários recebidos pela conta conectada aparecem aqui." : "Os resultados aparecem quando uma automação é executada."}</p>}
        <ul className="divide-y">{entries.slice(0, pageSize).map(item => {
          const received = instagramEventDate(item.received_at);
          if (tab === "comentarios") {
            const username = item.person_username && /^[a-z0-9._]{1,30}$/i.test(item.person_username) ? item.person_username : null;
            const name = item.person_name || (username ? "@" + username : "Pessoa no Instagram");
            const current = connection === item.connection_key;
            const publicStatus = item.public_status;
            const thread = item.comment_thread.filter(reply => !reply.owner || reply.text !== item.public_reply_text);
            const canReply = current && Boolean(item.post_id) && item.comment_can_reply && item.state !== "processing" && (!publicStatus || publicStatus === "failed");
            const label = publicStatus ? statusName[publicStatus] ?? "Resposta recusada"
              : item.state === "processing" ? "Em processamento" : "Aguardando resposta";
            return <li key={item.id} className="px-4 py-4 sm:px-5">
              <article className="grid min-w-0 gap-3" aria-label={"Comentário de " + name}>
                <div className="flex items-start gap-3">
                  {item.person_photo_url || !item.contact_id || !current
                    ? <ContactAvatar name={name} seed={item.person_username ?? item.id} src={item.person_photo_url} />
                    : <CustomerAvatar name={name} seed={item.contact_id} channel="instagram" />}
                  <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">{name}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        {username && name !== username && name !== "@" + username && <span>@{username}</span>}
                        {received && <time dateTime={received.toISOString()}>{formatDate.format(received)}</time>}
                        {item.comment_parent_id && <span>Resposta em um comentário</span>}
                        {item.post_id && !filters.post && <Link className="text-primary hover:underline" href={base + "?guia=comentarios&post=" + encodeURIComponent(item.post_id)}>Ver publicação</Link>}
                      </div>
                    </div>
                    <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", publicStatus === "sent"
                      ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>{label}</span>
                  </div>
                  {current && <InstagramCommentActions id={item.id} canDelete={Boolean(item.post_id) && item.state !== "processing" && publicStatus !== "sending"}
                    canReset={!!item.rule_name && (item.state === "completed" || item.state === "failed")} />}
                </div>

                <div className="grid min-w-0 gap-2.5 sm:ml-12">
                  <p className="max-w-[67ch] whitespace-pre-wrap break-words text-sm leading-relaxed">{item.text}</p>
                  {thread.length > 0 && <details className="w-fit max-w-full rounded-xl border px-3 py-2 text-sm">
                    <summary className="cursor-pointer font-medium">Respostas no Instagram ({thread.length})</summary>
                    <ul className="mt-2 grid gap-2 border-t pt-2">{thread.map((reply, index) => <li key={index}>
                      <p className="text-xs font-semibold">{reply.owner ? "Sua conta" : reply.author ?? "Pessoa no Instagram"}</p>
                      <p className="whitespace-pre-wrap break-words">{reply.text}</p>
                    </li>)}</ul>
                  </details>}
                  {item.public_reply_text && <div className="max-w-[67ch] rounded-xl border border-brand-soft bg-brand-tint px-3 py-2.5 text-sm">
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-brand-text"><MessageCircle size={13} aria-hidden /> Resposta publicada</p>
                    <p className="whitespace-pre-wrap break-words">{item.public_reply_text}</p>
                  </div>}
                  {item.detail && <p className="text-xs text-muted-foreground">{item.detail}</p>}
                  {canReply && <div className="max-w-[67ch]"><InstagramPublicReply id={item.id} /></div>}
                </div>
              </article>
            </li>;
          }
          const canOpen = item.conversation_id && item.connection_key === connection;
          return <li key={item.id} className="min-w-0 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">{item.kind === "comment" ? <MessageCircle size={16} aria-hidden /> : <Send size={16} aria-hidden />}
              {item.person_name || "Pessoa no Instagram"}</p>
            {received && <time dateTime={received.toISOString()} className="text-xs text-muted-foreground">{formatDate.format(received)}</time>}
          </div>
          <p className="my-2 whitespace-pre-wrap break-words text-sm">{item.text}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {item.rule_name && <span>{item.rule_name}</span>}
            {item.post_id && <span>Publicação {item.post_id}</span>}
            <span>{item.state === "processing" && item.stale ? "Execução sem confirmação" : statusName[item.state]}</span>
            {item.direct_sent_at && <span>{item.incoming_count ? "Respondeu ao Direct" : "Direct enviado · sem resposta no período"}</span>}
            {item.incoming_count > 0 && <span>{item.incoming_count} {item.incoming_count === 1 ? "mensagem recebida" : "mensagens recebidas"}</span>}
            {item.continuation_sent && <span>Mensagem de continuação enviada</span>}
            {item.continuation_moved && <span>Avançou ao responder</span>}
            {item.public_status && <span>{statusName[item.public_status] ?? "Resposta pública recusada"}</span>}
            {item.funnel_result && <span>{statusName[item.funnel_result]}</span>}
            {item.lead_id && <Link href={"/pipeline?oferta=" + encodeURIComponent(item.lead_id)} className="inline-flex items-center gap-1 text-primary"><GitBranch size={14} aria-hidden /> Abrir negociação</Link>}
          </div>
          {canOpen && item.conversation_id && <Link href={"/inbox?canal=instagram&conversation=" + encodeURIComponent(item.conversation_id)}
            className={buttonVariants({ size: "sm", variant: "outline", className: "mt-3" })}>
            <MessageCircle size={15} aria-hidden /> Abrir conversa
          </Link>}
          {item.detail && <p className="mt-2 text-sm text-muted-foreground">{item.detail}</p>}
        </li>})}</ul>
        {(page > 1 || entries.length > pageSize) && <footer className="flex justify-end gap-2 border-t p-3">
          {page > 1 && <Link href={href(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft size={15} aria-hidden /> Anterior</Link>}
          {entries.length > pageSize && <Link href={href(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Próxima <ChevronRight size={15} aria-hidden /></Link>}
        </footer>}
      </section>
  </>;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="rounded-xl bg-brand-tint p-2.5 text-brand-text"><Instagram size={19} aria-hidden /></span>
        <div><p className="font-semibold">{credentials?.username ? "@" + credentials.username : "Conta de Instagram"}</p>
          <p className="text-sm text-muted-foreground">{connection ? credentials?.source === "zernio" ? "Conectada pela Zernio" : "Conectada pela Meta oficial" : "Conexão indisponível"}</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {connection && <Link href="/inbox?canal=instagram" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <MessageCircle size={15} aria-hidden /> Caixa de Direct
        </Link>}
        <Link href="/settings/instagram" className={buttonVariants({ variant: "outline", size: "sm" })}>Configurar conta <ExternalLink size={14} aria-hidden /></Link>
        {connection && <InstagramActionButton action={{ action: "sync" }} label="Atualizar conexão de comentários" success="Inscrição de comentários atualizada." />}
      </div>
    </div>
    <nav aria-label="Automações de Instagram" className="wp-tabs">
      {Object.entries(validTabs).map(([key, label]) => <Link key={key} href={base + "?guia=" + key}
        aria-current={key === tab ? "page" : undefined}
        className={buttonVariants({ variant: key === tab ? "outline" : "ghost", size: "sm", className: key === tab ? "bg-background text-brand-text shadow-sm" : undefined })}>{label}</Link>)}
    </nav>
    {tab === "regras" ? <section className="overflow-hidden rounded-2xl border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border-b crm-panel-heading px-5 py-4">
        <h2 className="flex items-center gap-2 text-base font-bold tracking-tight">
          <Workflow size={19} aria-hidden className="text-brand-text" /> Regras cadastradas
          <span className="wp-count">{rules.length}</span>
        </h2>
        {connection && <Link href={base + "?regra=nova"} className={buttonVariants({ size: "sm" })}><Plus size={16} aria-hidden /> Nova automação</Link>}
      </header>
      {!rules.length && <p className="p-5 text-sm text-muted-foreground">Crie uma regra para enviar detalhes por Direct e registrar o interesse no funil.</p>}
      <ul className="grid gap-3 p-4 empty:hidden lg:grid-cols-2 2xl:grid-cols-3">{rules.map(rule => {
        const stage = stages.find(item => rule.settings.entryStageId === item.id);
        const current = connection === rule.connection_key;
        const active = current && !!rule.active_since;
        return <li key={rule.id} className={cn("grid min-w-0 grid-rows-[auto_1fr_auto] rounded-xl border",
          active ? "border-brand-soft bg-brand-tint" : "bg-card")}>
          <div className="flex items-start gap-3 p-4 pb-2">
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", active ? "bg-card text-brand-text" : "bg-muted text-text-2")}>
              <Workflow size={18} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="break-words font-semibold">{current ? <Link href={base + "?regra=" + rule.id} className="hover:underline">{rule.name}</Link> : rule.name}</h3>
              <p className={cn("mt-1 inline-flex items-center gap-1.5 text-xs font-medium", active ? "text-brand-text" : "text-muted-foreground")}>
                <span className={cn("size-1.5 rounded-full", active ? "bg-brand" : "bg-text-3")} aria-hidden />
                {!current ? "Outra conexão" : active ? "Ativa" : "Pausada ou rascunho"}
              </p>
            </div>
          </div>
          <dl className="grid gap-2 px-4 pb-4 pt-2 text-sm">
            <div><dt className="text-xs text-text-2">Palavras-chave</dt><dd className="mt-0.5 break-words font-medium">{rule.settings.keywords.join(", ")}</dd></div>
            <div><dt className="text-xs text-text-2">Funil de vendas e etapa</dt><dd className="mt-0.5 break-words">{stage ? <>{stage.funnel} · <StageBadge name={stage.name} color={stage.color} /></> : "Etapa indisponível"}</dd></div>
          </dl>
          <div className="flex flex-wrap items-start gap-2 border-t border-border/70 px-4 py-3">
            {current && <Link href={base + "?regra=" + rule.id} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <PencilLine size={14} aria-hidden /> Editar
            </Link>}
            {(current || rule.active_since) && <InstagramActionButton action={{ action: "toggle", id: rule.id, enabled: !rule.active_since }}
              intent={rule.active_since ? "pause" : "activate"} label={rule.active_since ? "Pausar" : "Ativar"} success={rule.active_since ? "Regra pausada." : "Regra ativa."} />}
          </div>
        </li>;
      })}</ul>
    </section> : tab === "comentarios" ? <InstagramMediaLibrary selected={filters.post} story={story} connected={!!connection}>
      {connection && policyId && <InstagramPublicationControls key={policyId} post={policyId} mode={policy?.mode ?? "manual"} guidance={policy?.guidance ?? ""} story={story} />}
      {story ? <section className="overflow-hidden rounded-2xl border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b crm-panel-heading px-5 py-4">
          <h2 className="font-semibold">{mentions ? "Menções em Stories" : filters.post ? "Respostas ao Story" : "Respostas e menções em Stories"}</h2>
          <Link href={base + "?guia=comentarios&midia=stories" + (mentions ? "" : "&mencoes=1")} className={buttonVariants({ variant: "outline", size: "sm" })}>{mentions ? "Ver todos os Stories" : "Gerenciar menções"}</Link>
        </header>
        {storyReplies.length ? <ul className="divide-y">{storyReplies.map(reply => <li key={reply.external_id} className="grid gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{reply.person_name ?? "Pessoa no Instagram"} · {reply.is_mention ? "Menção" : "Resposta"}</p>
            <time className="text-xs text-muted-foreground">{formatDate.format(new Date(reply.received_at))}</time>
          </div>
          <p className="break-words text-sm">{reply.text || "Story compartilhado"}</p>
          {reply.draft && <p className="w-fit whitespace-pre-wrap break-words rounded-xl bg-primary/5 p-3 text-sm"><strong>{reply.status === "sent" ? "Resposta da IA" : "Sugestão da IA"}</strong><br />{reply.draft}</p>}
          {reply.status === "uncertain" && <p className="text-xs text-muted-foreground">Confira o Direct antes de reenviar. O envio automático ficou sem confirmação.</p>}
          {reply.conversation_id && <Link href={"/inbox?canal=instagram&conversation=" + encodeURIComponent(reply.conversation_id)} className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}><MessageCircle size={15} aria-hidden /> Abrir Direct</Link>}
        </li>)}</ul> : <p className="p-5 text-sm text-muted-foreground">Respostas e menções recebidas pelo Direct aparecem aqui quando a conexão identifica o Story.</p>}
      </section> : activity}
    </InstagramMediaLibrary> : activity}
  </div>;
}
