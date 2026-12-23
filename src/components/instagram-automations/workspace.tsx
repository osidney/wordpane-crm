import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { SocialHeader, SocialNavigation } from "@/components/marketing/social-navigation";
import {Insight,Period,RulePhoto,RulePhotos,Trend} from "./performance";
import { Instagram } from "@/components/channel-icons";
import { PageHeader } from "@/components/ui/page-header";
import { AccountMenu, RuleDirectory } from "./rule-directory";
import { Metric, MetricGrid } from "@/components/ui/metric";
import Link from "next/link";
import { ContactAvatar } from "@/components/avatar";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { cn } from "@/lib/utils";
import { Bot, Users, Clock3, CircleCheck, ChevronLeft, ChevronRight, ChartColumn, MessagesSquare, Zap, GitBranch, MessageCircle, Plus, Send, Workflow } from "lucide-react";
import { notFound } from "next/navigation";
import { instagramOverview, getInstagramResults, instagramEventDate, instagramResultsQuery } from "@/server/instagram/automation-results";
import type { SessionContext } from "@/lib/auth/session";
import { buttonVariants } from "@/components/ui/button";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { canManageInstagramAutomations, instagramConnectionKey, listInstagramRules, listInstagramStages } from "@/server/instagram/automation-store";
import { InstagramCommentActions, InstagramPublicReply } from "./actions";
import { InstagramAutomationBuilder } from "./builder";
import { PostLink, InstagramImportComments, InstagramMediaLibrary, InstagramPublicationControls } from "./publications";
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
export async function InstagramAutomationWorkspace({ actor, search, social = false }: {
  social?: boolean;
  actor: SessionContext;
  search: Record<string, string | string[] | undefined>;
}) {
  if (!canManageInstagramAutomations(actor)) notFound();
  const org = actor.organizationId;
  const tab = search.guia === "comentarios" || search.guia === "resultados" ? search.guia : "regras";
  const [credentials, rules] = await Promise.all([getInstagramCredentialsByOrg(org), listInstagramRules(org)]);
  const connection = credentials?.status === "connected" ? instagramConnectionKey(credentials) : null;
  const editing = tab === "regras" && typeof search.regra === "string" && search.regra;
  const actions = editing ? <Link href="/settings/modules/instagram_automations" className={buttonVariants({variant:"outline",size:"sm"})}>Gerenciar módulo</Link>
      : connection ? <Link href={base+"?regra=nova"} className={buttonVariants({className:"min-h-10"})}><Plus size={16} aria-hidden/>Nova automação</Link>
      : <Link href="/settings/instagram" className={buttonVariants()}>Conectar Instagram</Link>;
  const heading = social ? (
    <SocialHeader title="Automações do Instagram" description="Gerencie respostas, comentários e oportunidades geradas no funil." actions={actions}>
      <SocialNavigation value="automacoes" />
    </SocialHeader>
  ) : <PageHeader className="max-sm:[&_.crm-band-actions]:w-full max-sm:[&_.crm-band-actions>a]:w-full" icon={Instagram} title="Automações do Instagram"
    description="Gerencie respostas, comentários e oportunidades geradas no funil."
    actions={actions}/>;
  if (editing) {
    const rule = editing === "nova" ? undefined : rules.find(item => item.id === editing);
    if (editing !== "nova" && !rule) notFound();
    return <div className="space-y-4">{heading}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={base} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft size={16} aria-hidden /> Voltar para automações</Link>
        <span className="text-sm text-muted-foreground">{credentials?.username ? "@" + credentials.username : null} {credentials?.source === "zernio" ? "· Zernio" : "· Meta oficial"}</span>
      </div>
      {connection && (!rule || rule.connection_key === connection)
        ? <InstagramAutomationBuilder key={editing} account={credentials?.username} base={base} rule={rule} stages={await listInstagramStages(org)} connection={connection} />
        : <p className="rounded-xl border bg-card p-4 text-sm">Esta regra precisa da conta de Instagram usada quando foi criada.</p>}
    </div>;
  }

  const filters = instagramResultsQuery(tab === "comentarios" ? "comentarios" : "resultados", search);
  const story = tab === "comentarios" && search.midia === "stories";
  const mentions = story && search.mencoes === "1";
  const policyId = mentions ? "mentions" : filters.post;
  const activeCredentials = connection && credentials ? credentials : null;
  const [results, policy, storyReplies, overview, stages] = await Promise.all([

    tab === "regras" || story ? null : getInstagramResults(org, filters),
    tab === "comentarios" && activeCredentials && policyId ? instagramPublicationPolicy(activeCredentials, policyId) : null,
    story && activeCredentials ? listInstagramStoryReplies(activeCredentials, filters.post, mentions) : [],
    tab === "regras" ? instagramOverview(org) : null,
    tab === "regras" && rules.length ? listInstagramStages(org) : [],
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
  const stagesById = new Map(stages.map(stage=>[stage.id,stage]));

  const counts=results?.comments;
  const ruleMap=new Map(rules.map(r=>[r.id,r]));
  const best=byRule.filter(r=>r.contacted>=5).sort((a,b)=>b.replied/b.contacted-a.replied/a.contacted)[0];
  const summary=stats?[
    stats.contacted?stats.replied+" de "+stats.contacted+" pessoas contatadas responderam ao Direct em até sete dias.":"Nenhuma pessoa contatada no período.",
    stats.contacted<10?"A amostra ainda é pequena para avaliar o desempenho.":!stats.replied?"Experimente encerrar o primeiro Direct com uma pergunta curta sobre o interesse da pessoa.":best&&byRule.length>1?"A automação “"+best.name+"” teve "+Math.round(best.replied/best.contacted*100)+"% de respostas.":""
  ].join(" "):"";
  const activity = <>
      {stats && <>
        <section className="min-w-0" aria-label="Resumo de desempenho">
          <header className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <h2 className="flex items-center gap-2 font-bold"><ChartColumn className="size-9 rounded-xl bg-brand-tint p-2 text-brand-text"/>Resumo de desempenho</h2>
            <Period days={filters.days}/>
          </header>
          <div>
            <MetricGrid>
              <Metric icon={MessageCircle} label="Comentários com gatilho" value={stats.matched.toLocaleString("pt-BR")} />
              <Metric icon={Send} label="Pessoas contatadas no Direct" value={stats.contacted.toLocaleString("pt-BR")} />
              <Metric icon={MessagesSquare} label="Pessoas que responderam" value={stats.replied.toLocaleString("pt-BR")} />
              <Metric icon={GitBranch} label="Oportunidades criadas" value={stats.opportunities.toLocaleString("pt-BR")} />
            </MetricGrid>
          </div>
          <details className="pt-2">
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
        {stats.matched>0 && results && <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
          <Trend points={results.trend}/>
          <Insight key={filters.days+filters.rule} permitted={actor.role==="owner"} period={filters.days} rule={filters.rule} summary={summary}/>
        </div>}
        {byRule.length > 0 && <section className="overflow-hidden rounded-2xl border bg-card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
          <h2 className="flex items-center gap-2 font-bold"><Workflow className="size-9 shrink-0 rounded-xl bg-brand-tint p-2 text-brand-text"/>Desempenho por automação</h2>
          {filters.rule && <Link className="text-sm text-brand-text underline" href={base+"?guia=resultados&periodo="+filters.days}>Ver todas</Link>}
          <small className="text-xs text-muted-foreground">Taxa de resposta = pessoas que responderam ÷ pessoas contatadas</small></header>
          <RulePhotos enabled={byRule.some(r=>{const x=ruleMap.get(r.id);return x?.connection_key===connection&&!!(x.post_id||x.settings.postIds?.length)})}>
          <ul className="divide-y">{byRule.map(rule =>{
            const r=ruleMap.get(rule.id);
            const photo=r?.connection_key===connection?r.settings.postIds?.[0]||r.post_id||undefined:undefined;
            const n=r?.settings.postIds?.length||(r?.post_id?1:0);
            const rate=rule.contacted?Math.round(rule.replied/rule.contacted*100):null;
            return <li key={rule.id}>
            <Link href={base + "?" + new URLSearchParams({ guia: "resultados", periodo: String(filters.days), automacao: rule.id })+"#historico"}
              className="relative grid grid-cols-2 items-center gap-3 p-4 hover:bg-muted/40 sm:grid-cols-5 xl:grid-cols-[minmax(0,2.3fr)_repeat(5,minmax(0,1fr))_auto]">
              <div className="col-span-full flex min-w-0 items-center gap-3 pr-8 xl:col-span-1 xl:pr-0"><RulePhoto id={photo}/><div className="min-w-0 text-sm font-bold [overflow-wrap:anywhere]">{rule.name||"Automação"}
              {r&&<p className="mt-1 text-xs font-medium text-muted-foreground">{n?n+(n===1?" publicação":" publicações"):r.settings.futureOnly?"Novas publicações":"Todas as publicações"}</p>}</div></div>
              {([["Comentários",rule.matched],["No Direct",rule.contacted],["Respostas",rule.replied],["Oportunidades",rule.opportunities]] as const).map(([k,v])=><div key={k}><small className="text-xs text-muted-foreground">{k}</small><b className="block text-lg">{v}</b></div>)}
              <div><small className="text-xs text-muted-foreground">Taxa de resposta</small><b className="block text-lg text-brand-text">{rate===null?"—":rate+"%"}</b><div className="h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width:(rate??0)+"%"}}/></div></div>
              <ChevronRight className="absolute right-3 top-5 size-8 rounded-xl border p-1.5 xl:static"/>
            </Link></li>})}</ul></RulePhotos>
        </section>}
      </>}
      <section id="historico" className="min-w-0 rounded-2xl border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border-b bg-card px-4 py-4">
          <h2 className="flex items-center gap-2 font-bold"><MessagesSquare className="size-9 rounded-xl bg-brand-tint p-2 text-brand-text"/>{tab === "comentarios" ? filters.post ? "Comentários da publicação" : "Comentários recebidos" : "Atividade recente"}</h2>
          <form key={JSON.stringify(filters)} action={base} className="flex min-w-0 flex-wrap gap-2 sm:[&>select]:w-48 sm:[&>input]:w-44 [&>select]:max-w-full [&>select]:min-w-0 [&>select]:min-h-10 [&>input]:min-h-10 max-sm:grid max-sm:w-full max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:[&>select]:col-span-full max-sm:[&>*]:min-w-0 max-sm:[&>*]:min-h-10">
            <input type="hidden" name="guia" value={tab} />
            {filters.post && <input type="hidden" name="post" value={filters.post} />}
            {tab === "comentarios" && <select name="respostas" aria-label="Status da resposta" defaultValue={filters.publicReply}
              className="rounded-xl border border-input bg-background px-3 py-1.5 text-sm">
              <option value="todos">Todos os comentários</option><option value="pendentes">Aguardando resposta</option>
              <option value="respondidos">Respondidos</option><option value="automacao">Pela automação</option><option value="equipe">Pela equipe</option>
            </select>}
            {tab === "resultados" && <>
              <input type="hidden" name="periodo" value={filters.days}/>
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
        {!entries.length && <p className="m-4 rounded-xl border border-dashed bg-muted/40 p-6 text-center text-sm text-muted-foreground">{q || filters.publicReply !== "todos"
          ? "Nenhum registro encontrado com esses filtros."
          : tab === "comentarios" ? "Os comentários recebidos pela conta conectada aparecem aqui." : "Os resultados aparecem quando uma automação é executada."}</p>}
        <ul className="divide-y">{entries.slice(0, pageSize).map(item => {
          const received = instagramEventDate(item.received_at);
          if (tab === "comentarios") {
            const username = item.person_username && /^[a-z0-9._]{1,30}$/i.test(item.person_username) ? item.person_username : null;
            const name = username===item.person_name?"@"+username:item.person_name || (username ? "@" + username : "Pessoa no Instagram");
            const current = connection === item.connection_key;
            const publicStatus = item.public_status;
            const thread = item.comment_thread.filter(reply => !reply.owner || reply.text !== item.public_reply_text);
            const canReply = current && Boolean(item.post_id) && item.comment_can_reply && item.state !== "processing" && (!publicStatus || publicStatus === "failed");
            const label = publicStatus==="sent"?"Respondido":publicStatus ? statusName[publicStatus] ?? "Resposta recusada"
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
                        {!current && item.post_id && !filters.post && <Link className="text-primary hover:underline" href={base + "?guia=comentarios&post=" + encodeURIComponent(item.post_id)}>Ver publicação</Link>}
                      </div>
                    </div>
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", publicStatus === "sent"
                      ? "bg-brand-tint text-brand-text" : publicStatus||item.state==="processing"?"bg-muted text-muted-foreground":"bg-amber-500/10 text-amber-800 dark:text-amber-300")}>{publicStatus==="sent"?<CircleCheck size={13}/>:<Clock3 size={13}/>}{label}</span>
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
                  {item.public_reply_text && <div className="rounded-xl rounded-tl-none border-l-2 border-brand-soft bg-brand-tint/70 px-3 py-2.5 text-sm">
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-brand-text">{item.public_reply_origin==="automation"?<><Bot size={15}/>Automação{item.rule_name?" · "+item.rule_name:""}</>:item.public_reply_origin==="instagram"?<><Users size={15}/>Equipe</>:"Resposta no Instagram"}</p>
                    <p className="whitespace-pre-wrap break-words">{item.public_reply_text}</p>
                  </div>}
                  {item.detail && <p className="text-xs text-muted-foreground">{item.detail}</p>}
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 [&>form]:basis-full">
                   {current&&item.post_id&&!filters.post&&<div className="mr-auto min-w-0"><PostLink id={item.post_id}/></div>}
                   {current&&item.conversation_id&&<Link className={buttonVariants({variant:"outline",size:"sm"})} href={"/inbox?canal=instagram&conversation="+encodeURIComponent(item.conversation_id)}><MessagesSquare size={15}/>Ver conversa</Link>}
                   {canReply && <InstagramPublicReply id={item.id}/>}</div>
                </div>
              </article>
            </li>;
          }
          const canOpen = item.conversation_id && item.connection_key === connection;
          const name=item.person_name||item.person_username||"Pessoa no Instagram";
          return <li key={item.id} className="flex min-w-0 items-start gap-3 p-4 sm:px-5">
            {item.person_photo_url||!canOpen||!item.contact_id?<ContactAvatar name={name} seed={item.person_username??item.id} src={item.person_photo_url}/>:<CustomerAvatar name={name} seed={item.contact_id} channel="instagram"/>}
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <strong className="text-sm text-foreground">{item.person_username?"@"+item.person_username:name}</strong>
              {received&&<time dateTime={received.toISOString()}>{formatDate.format(received)}</time>}
              {item.rule_name&&<span className="sm:ml-auto">{item.rule_name}</span>}
            </div>
            <p className="my-2 whitespace-pre-wrap text-sm">{item.text}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1 [&>span]:rounded-lg [&>span]:px-2 [&>span]:py-1">
            {item.direct_sent_at&&<span className="bg-blue-500/10 text-blue-700 dark:text-blue-300"><Send size={13}/>Direct enviado</span>}
            {item.public_status&&<span className={item.public_status==="sent"?"bg-brand-tint text-brand-text":"bg-muted"}><MessageCircle size={13}/>{statusName[item.public_status]??"Resposta pública recusada"}</span>}
            {item.direct_sent_at&&(item.incoming_count>0?<span className="bg-brand-tint text-brand-text"><MessagesSquare size={13}/>Respondeu ao Direct ({item.incoming_count})</span>:<span className="bg-amber-500/10 text-amber-800 dark:text-amber-300"><Clock3 size={13}/>Sem resposta no período</span>)}
            {item.funnel_result&&<span className="bg-violet-500/10 text-violet-700 dark:text-violet-300"><GitBranch size={13}/>{statusName[item.funnel_result]||"Etapa não confirmada"}</span>}
            {item.continuation_sent&&<span className="bg-muted">Mensagem de continuação enviada</span>}
            {item.continuation_moved&&<span className="bg-muted">Avançou ao responder</span>}
            {item.state!=="completed"&&<span className={item.state==="failed"||item.stale&&item.state==="processing"?"bg-destructive/10 text-destructive":"bg-muted"}>{item.state==="processing"&&item.stale?"Execução sem confirmação":statusName[item.state]||"Em análise"}</span>}
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {canOpen&&item.conversation_id&&<Link href={"/inbox?canal=instagram&conversation="+encodeURIComponent(item.conversation_id)} className={buttonVariants({size:"sm",variant:"outline"})}><MessageCircle size={15}/>Ver conversa</Link>}
            {item.lead_id&&<Link href={"/pipeline?oferta="+encodeURIComponent(item.lead_id)} className={buttonVariants({size:"sm",variant:"ghost",className:"text-brand-text"})}><GitBranch size={14}/>Abrir negociação</Link>}
            </div></div>
            {item.detail&&<p className="mt-2 text-sm text-muted-foreground">{item.detail}</p>}
            {item.post_id&&<details className="mt-2 text-xs text-muted-foreground"><summary className="w-fit cursor-pointer">Detalhes da execução</summary><p className="mt-1">{statusName[item.state]} · Publicação {item.post_id}</p></details>}
            </div>
        </li>})}</ul>
        {(page > 1 || entries.length > pageSize) && <footer className="flex justify-end gap-2 border-t p-3">
          <PageControls page={page}
            previous={page > 1 && <Link href={href(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}><PageLeft aria-hidden/><span>Anterior</span></Link>}
            next={entries.length > pageSize && <Link href={href(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}><span>Próxima</span><PageRight aria-hidden/></Link>} />
        </footer>}
      </section>
  </>;

  return <div className="min-w-0 space-y-4">
    {heading}
    <div className="wp-ig-account grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-3 sm:flex sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="rounded-xl bg-brand-tint p-2.5 text-brand-text"><Instagram size={19} aria-hidden/></span>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm [overflow-wrap:anywhere]"><strong>{credentials?.username ? "@" + credentials.username : "Conta de Instagram"}</strong>
          {connection?<><span className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2 py-1 text-xs font-semibold text-brand-text"><span className="size-1.5 rounded-full bg-current"/>Conectada</span><span className="text-xs text-muted-foreground">via {credentials?.source==="zernio"?"Zernio":"Meta oficial"}</span></>:<span className="text-sm text-muted-foreground">Conexão indisponível</span>}</div>
      </div>
      {connection && <Link href="/inbox?canal=instagram" className={buttonVariants({ variant: "outline", size: "sm",className:"min-h-10 max-sm:order-last max-sm:col-span-full" })}>
        <MessageCircle size={15} aria-hidden /> Caixa de Direct
      </Link>}
      <AccountMenu connected={!!connection}/>
    </div>
    <nav aria-label="Automações do Instagram" className="wp-section-tabs">
      {Object.entries(validTabs).map(([key,label])=>{
        const Icon=key==="regras"?Workflow:key==="comentarios"?MessagesSquare:ChartColumn;
        return <Link key={key} href={base+"?guia="+key} aria-current={key===tab?"page":undefined} className={cn("flex min-h-10 min-w-0 items-center justify-center gap-2 rounded-xl text-xs font-semibold sm:text-sm",key===tab?"bg-card text-brand-text shadow-sm":"text-muted-foreground hover:bg-card")}><Icon size={16} className="max-sm:hidden"/>{label}</Link>;
      })}
    </nav>
    {tab === "regras" ? <>
      {overview&&<div className="grid gap-2">
      <MetricGrid>
        <Metric icon={Zap} tone="brand" label="Regras ativas" value={rules.filter(r=>r.connection_key===connection&&r.active_since).length+" de "+rules.length}/>
        <Metric icon={MessageCircle} tone="blue" label="Comentários com gatilho" value={overview.matched.toLocaleString("pt-BR")}/>
        <Metric icon={Send} tone="violet" label="Contatos no Direct" value={overview.contacted.toLocaleString("pt-BR")}/>
        <Metric icon={GitBranch} tone="amber" label="Oportunidades criadas" value={overview.opportunities.toLocaleString("pt-BR")}/>
      </MetricGrid>
      <p className="text-xs text-muted-foreground">Atividade de todas as regras nos últimos 30 dias. A busca e os filtros alteram apenas a lista.</p></div>}
      <RuleDirectory rows={rules.map(rule=>({
        id:rule.id,name:rule.name,keywords:rule.settings.keywords,
        scope:rule.settings.futureOnly?"Publicações a partir da ativação":rule.settings.postIds?.length?rule.settings.postIds.length+" publicações selecionadas":rule.post_id?"1 publicação selecionada":"Todas as publicações",
        enabled:!!rule.active_since,current:rule.connection_key===connection,stage:stagesById.get(rule.settings.entryStageId),clicks:rule.clicks,downloads:rule.downloads,
      }))}/>
    </> : tab === "comentarios" ? <>{counts&&<div className="grid gap-2"><MetricGrid>
      <Metric icon={MessagesSquare} tone="brand" label="Comentários recebidos" value={counts.total}/>
      <Metric icon={Clock3} tone="amber" label="Aguardando resposta" value={counts.pending}/>
      <Metric icon={Bot} tone="violet" label="Pela automação" value={counts.automatic}/>
      <Metric icon={Users} tone="blue" label="Pela equipe" value={counts.team}/>
      </MetricGrid><small className="text-xs text-muted-foreground">{filters.post?"Publicação selecionada":"Todas as publicações"} · Contagens do CRM antes da busca e do filtro de resposta.{counts.other>0?" Sem origem identificada em "+counts.other+" resposta(s).":""}</small></div>}
      <InstagramMediaLibrary selected={filters.post} story={story} connected={!!connection}>
      {connection && policyId && <InstagramPublicationControls key={policyId} post={policyId} mode={policy?.mode ?? "manual"} guidance={policy?.guidance ?? ""} story={story} />}
      {story ? <section className="overflow-hidden rounded-2xl border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-4">
          <h2 className="flex items-center gap-2 font-bold"><MessageCircle className="size-9 rounded-xl bg-brand-tint p-2 text-brand-text"/>{mentions ? "Menções em Stories" : filters.post ? "Respostas ao Story" : "Respostas e menções em Stories"}</h2>
          <Link href={base + "?guia=comentarios&midia=stories" + (mentions ? "" : "&mencoes=1")} className={buttonVariants({ variant: "outline", size: "sm" })}>{mentions ? "Ver todos os Stories" : "Gerenciar menções"}</Link>
        </header>
        {storyReplies.length ? <ul className="divide-y">{storyReplies.map(reply => <li key={reply.external_id} className="grid gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{reply.person_name ?? "Pessoa no Instagram"} · {reply.is_mention ? "Menção" : "Resposta"}</p>
            <time className="text-xs text-muted-foreground">{formatDate.format(new Date(reply.received_at))}</time>
          </div>
          <p className="break-words text-sm">{reply.text || "Story compartilhado"}</p>
          {reply.draft && <p className="w-fit whitespace-pre-wrap break-words rounded-xl bg-brand-tint p-3 text-sm"><strong>{reply.status === "sent" ? "Resposta da IA" : "Sugestão da IA"}</strong><br />{reply.draft}</p>}
          {reply.status === "uncertain" && <p className="text-xs text-muted-foreground">Confira o Direct antes de reenviar. O envio automático ficou sem confirmação.</p>}
          {reply.conversation_id && <Link href={"/inbox?canal=instagram&conversation=" + encodeURIComponent(reply.conversation_id)} className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}><MessageCircle size={15} aria-hidden /> Abrir Direct</Link>}
        </li>)}</ul> : <p className="p-5 text-sm text-muted-foreground">Respostas e menções recebidas pelo Direct aparecem aqui quando a conexão identifica o Story.</p>}
      </section> : activity}
    </InstagramMediaLibrary></> : activity}
  </div>;
}
