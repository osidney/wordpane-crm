"use client";
import { useState } from "react";
import {
  Archive, ArrowUpRight, Check, ChevronLeft, ChevronRight, ExternalLink, ListFilter,
  MessageSquareQuote, Pause, Play, Plus, Radar, RefreshCw, RotateCcw, Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { PageControls } from "@/components/ui/page-controls";
import {
  radarBackfill, radarConditions, radarNextSteps, radarStatuses, radarVerdicts,
  type RadarData, type RadarItem, type RadarRule, type RadarStatus,
} from "@/lib/prospect-radar";
import { api, Field, Notice, safeUrl, sources, useData, when } from "./common";
import styles from "./radar.module.css";

const endpoint = "/api/prospecting/radar";
type Dialog = { op:"create" } | { op:"analyze"; item:RadarItem } | { op:"archive"; rule:RadarRule };
type Props = { manage:boolean; onCompany:(id:string)=>void; onSearch:()=>void };

export function ProspectRadar({ manage, onCompany, onSearch }:Props) {
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState<RadarStatus>("pending");
  const [kind, setKind] = useState("");
  const [rule, setRule] = useState("");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [signal, setSignal] = useState("keywords");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const query = new URLSearchParams({status, page:String(page)});
  if (kind) query.set("kind",kind);
  if (rule) query.set("rule",rule);
  const {data,error:fetchError} = useData<RadarData>(endpoint+"?"+query,version);
  const request = data?.summary.requests ?? 0;

  function open(next:Dialog | null) {
    setDialog(next);
    setSignal("keywords");
    setError("");
    setNotice("");
  }
  function reset() {
    setPage(1);
    setRule("");
    setKind("");
    setStatus("pending");
  }
  async function act(body:Record<string,unknown>, message:string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{found?:number}>(endpoint,body);
      if (body.op==="create") reset();
      if (body.op==="archive" && rule===body.id) {setRule("");setPage(1);}
      setDialog(null);
      setNotice(message + (result.found ? " Novos sinais encontrados na base · "+result.found : ""));
      setVersion(v=>v+1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir a operação.");
    } finally {
      setBusy(false);
    }
  }
  function review(id:string, status:RadarStatus) {
    void act({op:"review",id,status},status==="pending" ? "Sinal reaberto." :
      status==="dismissed" ? "Sinal descartado. O cadastro da empresa foi mantido." : "Revisão registrada.");
  }

  return <section className={styles.radar} aria-label="Radar de oportunidades">
    <header className={styles.hero}>
      <div className={styles.column}>
        <strong><Radar size={18}/> Radar de oportunidades</strong>
        <h2>{data ? data.summary.pending===0 ? "Nenhum sinal pendente" :
          data.summary.pending===1 ? "1 sinal para revisar" : data.summary.pending+" sinais para revisar" : "Sinais de interesse"}</h2>
        <p>{request ? request+(request===1 ? " possível pedido explícito. " : " possíveis pedidos explícitos. ") : ""}
          Confira a fonte antes de abordar a empresa.</p>
      </div>
      <div className={styles.actions}>
        <Button variant="outline" onClick={onSearch}><Plus size={15}/> Nova extração</Button>
        {manage && <Button onClick={()=>open({op:"create"})}><Radar size={16}/> Nova regra</Button>}
      </div>
    </header>
    <Notice message={!dialog && error || fetchError} error/>
    <Notice message={notice}/>
    <div className={styles.layout}>
      <section className={styles.panel}>
        <div className={styles.head}>
          <h3><MessageSquareQuote size={18}/> Sinais de interesse</h3>
          <Button size="sm" variant="outline" onClick={()=>setVersion(v=>v+1)} disabled={busy}>
            <RefreshCw size={14}/> Atualizar
          </Button>
        </div>
        <nav className={styles.tabs} aria-label="Situação do sinal">
          {(Object.keys(radarStatuses) as RadarStatus[]).map(key=><button type="button" key={key}
            aria-pressed={status===key} onClick={()=>{setStatus(key);setPage(1);setNotice("");}}>
            {radarStatuses[key]}</button>)}
        </nav>
        <div className={styles.filters}>
          <select aria-label="Tipo de sinal" value={kind} onChange={e=>{setKind(e.target.value);setPage(1);}}>
            <option value="">Todos os sinais</option>
            <option value="request">Pedidos explícitos</option>
            <option value="opportunity">Oportunidades prováveis</option>
          </select>
          <select aria-label="Regra de monitoramento" value={rule} onChange={e=>{setRule(e.target.value);setPage(1);}}>
            <option value="">Todas as regras</option>
            {data?.rules.map(r=><option key={r.id} value={r.id}>{r.service} · {r.keywords.join(", ") || radarConditions[r.signal]}</option>)}
          </select>
        </div>
        {!data && !fetchError && <p className={styles.empty} role="status">Consultando sinais…</p>}
        {data && !data.total && <div className={styles.empty}>
          <Radar size={30}/>
          <strong>{kind || rule || status!=="pending" ? "Nenhum sinal nesta seleção" :
            data.rules.length ? "Nenhum sinal para revisar" : "O que sua empresa oferece?"}</strong>
          {kind || rule || status!=="pending" ?
            <Button variant="outline" size="sm" onClick={reset}>Limpar filtros</Button> :
            <p>{data.rules.length ? "Novas oportunidades aparecem aqui quando os resultados das buscas atendem às regras." :
              manage ? "Crie uma regra para encontrar possíveis clientes nas buscas salvas e nas próximas extrações." :
              "Peça a um administrador para configurar a primeira regra."}</p>}
        </div>}
        {data?.items.map(item=>{
          const link = item.url && safeUrl(item.url);
          return <article key={item.id} className={styles.item}>
            <div className={styles.line}>
              <span className={styles.tag} data-request={item.kind==="request"}>{radarVerdicts[item.kind]}</span>
              <span className={styles.score} title="Pontos de prioridade pela linguagem, termos e fonte. Não indicam probabilidade de venda.">
                {item.score} pts</span>
              <span className={styles.meta}>{sources[item.source as keyof typeof sources] ?? "Fonte pública"} · {when(item.detectedAt)}</span>
            </div>
            <h4>{item.name} <span>· {item.service}</span></h4>
            <blockquote>{item.excerpt}</blockquote>
            <div className={styles.line}>
              <span className={styles.meta}>{item.reason}</span>
              {link && <a href={link} target="_blank" rel="noreferrer noopener">Ver fonte <ExternalLink size={13}/></a>}
            </div>
            {item.query && <p className={styles.meta}>Busca de origem · {item.query}</p>}
            {item.analysis && <div className={styles.advice}>
              <strong><Sparkles size={15}/> IA · {radarVerdicts[item.analysis.verdict]}</strong>
              <p>“{item.analysis.quote}”</p>
              <p>{radarNextSteps[item.analysis.next]}</p>
            </div>}
            <div className={styles.actions}>
              <Button size="sm" variant="outline" onClick={()=>onCompany(item.companyId)}>Abrir empresa <ArrowUpRight size={14}/></Button>
              {manage && status==="pending" && !item.analysis && <Button size="sm" variant="ghost" disabled={busy}
                onClick={()=>open({op:"analyze",item})}><Sparkles size={15}/> Analisar com IA</Button>}
              {data.canReview && (status==="pending" ? <>
                <Button size="sm" variant="ghost" disabled={busy} onClick={()=>review(item.id,"dismissed")}>Descartar</Button>
                <Button size="sm" disabled={busy} onClick={()=>review(item.id,"reviewed")}><Check size={14}/> Marcar como revisado</Button>
              </> : <Button size="sm" variant="ghost" disabled={busy} onClick={()=>review(item.id,"pending")}><RotateCcw size={14}/> Reabrir</Button>)}
            </div>
          </article>;
        })}
        {data && data.pages>1 && <div className={styles.pages}>
          <PageControls label="Páginas do radar" page={data.page} pages={data.pages}
            previous={<Button size="sm" variant="outline" disabled={data.page===1} onClick={()=>setPage(data.page-1)}><ChevronLeft size={14}/> Anterior</Button>}
            next={<Button size="sm" variant="outline" disabled={data.page===data.pages} onClick={()=>setPage(data.page+1)}>Próxima <ChevronRight size={14}/></Button>}/>
        </div>}
      </section>
      <aside className={styles.panel}>
        <div className={styles.head}>
          <h3><ListFilter size={18}/> Monitoramento</h3>
          {data && <span className={styles.tag}>{data.summary.rules} {data.summary.rules===1 ? "ativa" : "ativas"}</span>}
        </div>
        <p className={styles.tip}>Cada regra acompanha as extrações, inclusive as recorrentes. A verificação local não consome IA nem envia mensagens.</p>
        {data?.rules.map(r=><div className={styles.rule} key={r.id}>
          <div className={styles.line}><strong>{r.service}</strong>{!r.enabled && <span className={styles.meta}>Pausada</span>}</div>
          <p className={styles.meta}>{radarConditions[r.signal]}</p>
          {!!r.keywords.length && <div className={styles.line}>{r.keywords.map(k=><span key={k} className={styles.term}>{k}</span>)}</div>}
          {manage && <div className={styles.actions}>
            <Button size="sm" variant="outline" disabled={busy} onClick={()=>act({op:"toggle",id:r.id,enabled:!r.enabled},
              r.enabled ? "Regra pausada." : "Regra ativa para as próximas extrações.")}>
              {r.enabled ? <><Pause size={13}/> Pausar</> : <><Play size={13}/> Retomar</>}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={()=>open({op:"archive",rule:r})}><Archive size={13}/> Arquivar</Button>
          </div>}
        </div>)}
        <details className={styles.explain}>
          <summary>Como calculamos a prioridade?</summary>
          <p>Pedidos em publicações com link começam com 85 pontos. Os demais sinais começam com 50 por palavras ou 55 por condição. O link soma 5 e cada termo soma 5, até 10 por termos.</p>
          <p>Os pontos ordenam a revisão. Eles não representam probabilidade de venda nem autorização para contato.</p>
        </details>
      </aside>
    </div>
    {dialog?.op==="create" && <CrmDialog title="Nova regra de monitoramento" icon={Radar}
      description="Defina qual serviço oferecer e o que procurar nas extrações." busy={busy} onClose={()=>open(null)}
      footer={<><Button variant="outline" disabled={busy} onClick={()=>open(null)}>Cancelar</Button>
        <Button form="radar-create" type="submit" disabled={busy}>{busy ? "Salvando…" : "Ativar regra"}</Button></>}>
      <form id="radar-create" className={styles.form} onSubmit={e=>{
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const keywords = String(form.get("keywords")).split(/[,;\n]/).map(k=>k.trim()).filter(Boolean);
        if (keywords.length>10 || keywords.some(k=>k.length<2 || k.length>70) || (signal==="keywords"&&!keywords.length))
          return setError("Informe até 10 termos de 2 a 70 caracteres cada.");
        void act({op:"create",service:form.get("service"),signal,keywords,backfill:form.has("backfill")},"Regra ativada.");
      }}>
        <Field label="Serviço de interesse"><input required minLength={2} maxLength={150} data-dialog-autofocus
          name="service" placeholder="Ex. Criação de sites"/></Field>
        <Field label="Sinal a monitorar"><select value={signal} onChange={e=>setSignal(e.target.value)}>
          {Object.entries(radarConditions).map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select></Field>
        <Field label={signal==="keywords" ? "Palavras ou frases" : "Restringir por termos (opcional)"}>
          <textarea name="keywords" rows={3} required={signal==="keywords"} maxLength={720} placeholder="site, loja virtual, página de vendas"/>
        </Field>
        <p className={styles.meta}>Separe até 10 termos por vírgula. Basta encontrar um deles no mesmo resultado.</p>
        <label className={styles.check}><input type="checkbox" name="backfill" defaultChecked/>
          Verificar também os últimos {radarBackfill} resultados salvos</label>
        <Notice error message={error}/>
      </form>
    </CrmDialog>}
    {dialog?.op==="archive" && <CrmDialog title="Arquivar regra?" icon={Archive} confirmation="warning"
      subject={dialog.rule.service} busy={busy} onClose={()=>open(null)}
      footer={<><Button variant="outline" disabled={busy} onClick={()=>open(null)}>Cancelar</Button>
        <Button disabled={busy} onClick={()=>act({op:"archive",id:dialog.rule.id},"Regra arquivada.")}>Arquivar</Button></>}>
      <p>A regra deixará de monitorar buscas. Os sinais já encontrados continuam disponíveis. Para interromper temporariamente, use Pausar.</p>
      <Notice error message={error}/>
    </CrmDialog>}
    {dialog?.op==="analyze" && <CrmDialog title="Analisar sinal com IA?" icon={Sparkles} confirmation="info"
      subject={dialog.item.name} busy={busy} onClose={()=>open(null)}
      footer={<><Button variant="outline" disabled={busy} onClick={()=>open(null)}>Cancelar</Button>
        <Button disabled={busy} onClick={()=>act({op:"analyze",id:dialog.item.id,confirmed:true},"Parecer disponível para revisão.")}>
          {busy ? "Analisando…" : "Analisar sinal"}</Button></>}>
      <p>O provedor de IA da Prospecção receberá o trecho, o serviço e o tipo de sinal. A consulta pode gerar custo. Você revisa o parecer e decide a próxima etapa.</p>
      <Notice error message={error}/>
    </CrmDialog>}
  </section>;
}
