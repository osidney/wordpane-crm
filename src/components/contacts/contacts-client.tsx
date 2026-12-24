"use client";
import { AcquisitionBadge } from "@/components/acquisition-badge";
import {SegmentSelector} from "@/components/label-segments"
import {Chips,LabelTools,useLabels} from "@/components/contact-labels"
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { StageBadge } from "@/components/pipeline/stage-badge";
import { ProfileDialog } from "./profile-dialog";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ShoppingBag,
  ArchiveRestore,
  BotOff,
  Pencil,
  MessageSquareText,
  Mail,
  ClipboardList,
  Search, SlidersHorizontal,
  Send,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { CHANNEL_LABEL, isChannel } from "@/lib/channels";
import { ChannelBadge } from "@/components/channel-badge";
import styles from "./contacts-directory.module.css";
import type { ContactDto } from "@/lib/types";
import { formatPhone } from "@/lib/utils";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SOURCE_LABELS } from "@/server/contact-source";
import { PriorityBadge } from "@/components/pipeline/priority-picker";
import { ImportContactsDialog } from "./import-contacts-dialog";
import { NewContactDialog } from "./new-contact-dialog";
import { StartConversation } from "./start-conversation";

export function ContactsClient({intelligence=false,billing=false,initialContact=null,canExport=false,food=false}:{intelligence?:boolean;food?:boolean;billing?:boolean;initialContact?:ContactDto|null;canExport?:boolean}) {
  const router = useRouter();
  const [segment,setSegment]=useState("");
  useEffect(()=>{setSegment(new URLSearchParams(location.search).get("segment")||"")},[])
  const labels=useLabels(),[checked,check]=useState<string[]>([]),[filterLabels,setFilterLabels]=useState<string[]>([])
  useEffect(()=>{const id=new URLSearchParams(location.search).get("etiqueta");if(id)setFilterLabels([id])},[])
  const [contacts, setContacts] = useState<ContactDto[]>([]);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("all");
  const [stages, setStages] = useState<{id:string; label:string}[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<ContactDto | null>(initialContact);
  const [creando, setCreando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [escribiendo, setEscribiendo] = useState<ContactDto | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Mismo rescate que en la Bandeja: lo tecleado antes de que hidrate el JS
  // se perdía en silencio. Ver conversation-list.tsx.
  useEffect(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed) setQuery(typed);
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/pipeline/stages?include=funnels").catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as { stages: { id:string; name:string; funnelId:string }[]; funnels:{id:string;name:string}[] };
      const names = new Map(data.funnels.map(f => [f.id,f.name]));
      setStages(data.stages.map(s => ({id:s.id,label:(names.get(s.funnelId) || "Funil " + s.funnelId) + " · " + s.name})));
    })();
  }, []);

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({page:1, pages:1, total:0, pageSize:25});
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const refetch = () => setReload(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({page:String(page)});
      if(segment)params.set("segment",segment);
      filterLabels.forEach(id=>params.append("label",id));check([]);
      if (query.trim()) params.set("q", query.trim());
      if (stage !== "all") params.set("stageId", stage);
      if (showArchived) params.set("archived","true");
      try {
        const res = await fetch(`/api/contacts?${params}`, {signal: controller.signal});
        if (!res.ok) throw Error();
        const data = await res.json();
        if (controller.signal.aborted) return;
        setContacts(data.contacts);
        setPagination(data.pagination);
        setPage(data.pagination.page);
        listRef.current?.scrollTo({top:0});
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 150);
    return () => {clearTimeout(timer); controller.abort();};
  }, [page, query, stage, showArchived, reload, filterLabels, segment]);

  async function patch(id: string, body: Record<string, unknown>) {
    await fetch(`/api/contacts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    void refetch();
  }

  return (
    <div className={styles.page}>
        <PageHeader className={styles.heading}
          icon={Users}
          title="Contatos"
          description={<span aria-live="polite">{loading ? "Carregando contatos…" : failed ? "Lista indisponível" : `${pagination.total} ${pagination.total === 1 ? "contato encontrado" : "contatos encontrados"}`}</span>}
          actions={
            <>
              <Button size="sm" variant="default" onClick={() => setCreando(true)}>
                <UserPlus className="h-4 w-4" strokeWidth={1.8} />
                Novo contato
              </Button>
              <Button size="sm" variant="outline" onClick={() => setImportando(true)}>
                <Upload className="h-4 w-4" strokeWidth={1.8} />
                Importar
              </Button>
              {canExport && <Link href={"/api/contacts/export?"+new URLSearchParams([...filterLabels.map(id=>["label",id]),...(segment?[["segment",segment]]:[])]).toString()} prefetch={false} download className="inline-flex items-center rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent">Exportar CSV</Link>}
            </>
          }
        />
      <section aria-label="Diretório de contatos" className={styles.directory}>
        <div><div className="px-4 pt-3"><SegmentSelector value={segment} onChange={id=>{setPage(1);setSegment(id)}}/></div><LabelTools d={labels} ids={checked} filter={filterLabels} select={v=>{setPage(1);setFilterLabels(v)}} clear={()=>{check([]);refetch()}}/>
        <div className={styles.toolbar}>
          <h2 className={styles.directoryTitle}>
            Lista de contatos
            {!loading && !failed && <span className="wp-count">{pagination.total.toLocaleString("pt-BR")}</span>}
          </h2>
          <div className={styles.search}>
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              ref={inputRef}
              placeholder="Buscar por nome ou telefone…"
              type="search"
              aria-label="Buscar contato"
              defaultValue=""
              onChange={(e) => {setPage(1); setQuery(e.target.value);}}
              className="w-full pl-8"
            />
          </div>
          <button type="button" aria-label="Filtros de contatos" aria-controls="contact-filters"
            aria-expanded={filtersOpen} className={styles.toggle} onClick={()=>setFiltersOpen(!filtersOpen)}>
            <SlidersHorizontal size={16} aria-hidden />
            {(showArchived || stage !== "all") && <span className="wp-count">{Number(showArchived)+Number(stage!=="all")}</span>}
          </button>
          <div id="contact-filters" data-expanded={filtersOpen} className={styles.filters}>
            <label className={styles.archiveFilter}>
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => {setPage(1); setShowArchived(e.target.checked);}}
                className="accent-primary"
              />
              Ver arquivados
            </label>
            {stages.length > 0 && (
              <select
                value={stage}
                onChange={(e) => {setPage(1); setStage(e.target.value);}}
                aria-label="Filtrar por etapa do funil"
                className={styles.stageFilter}
              >
                <option value="all">Todas as etapas</option>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        </div><div ref={listRef} aria-busy={loading} className={styles.results}>
          {failed ? <p className="p-4 text-sm">Não foi possível carregar os contatos. <Button variant="ghost" onClick={refetch}>Tentar novamente</Button></p> : loading ? <p className="p-4 text-sm text-muted-foreground">Carregando contatos…</p> : contacts.length === 0 ? (
            segment || filterLabels.length || query.trim() || stage !== "all" ? (
              <EmptyState
                icon={Search}
                className="h-full"
                title="Nenhum resultado"
                description={
                  <>
                    Nenhum contato encontrado{query.trim() ? ` para “${query.trim()}”` : ""}
                    {stage !== "all" ? ` na etapa “${stages.find(s => s.id === stage)?.label ?? stage}”` : ""}.
                  </>
                }
              />
            ) : (
              <EmptyState
                icon={Users}
                className="h-full"
                title="Nenhum contato"
                description="Quem enviar uma mensagem ao seu WhatsApp aparecerá aqui automaticamente."
              />
            )
          ) : (
            <table className={styles.table} aria-label="Lista de contatos">
              <thead>
                <tr>
                  <th scope="col">Contato</th>
                  <th scope="col">Canal / conta</th>
                  <th scope="col">Etapa</th>
                  <th scope="col">Prioridade</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="flex min-w-0 items-center gap-3">
                        {labels.edit&&labels.labels.length>0&&<input type="checkbox" aria-label={"Selecionar "+c.name} checked={checked.includes(c.id)} onChange={e=>check(e.target.checked?[...checked,c.id]:checked.filter(x=>x!==c.id))}/>}<CustomerAvatar name={c.name} seed={c.id} channel={c.channel} />
                        <div className="min-w-0">
                          <button type="button" className={styles.contactName} onClick={() => setEditing(c)} aria-label={`Abrir ficha de ${c.name}`}>
                            {c.name}
                          </button>
                          <p className={styles.phone}>{formatPhone(c.phone)}</p>
                          <Chips data={labels} id={c.id}/>{c.notes && <p title={c.notes} className={styles.notes}>{c.notes}</p>}
                          <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
                            {c.archivedAt && <Badge variant="secondary">Arquivado</Badge>}
                            {c.aiPaused && (
                              <Badge variant="warning" title="Sua equipe atende este contato manualmente">
                                <BotOff aria-hidden size={12} className="mr-1" /> Sem agente
                              </Badge>
                            )}
                            <AcquisitionBadge origin={c.acquisition}/>
                            {!(c.acquisition && c.source?.value==="anuncio") && c.source?.source === "capturada" && SOURCE_LABELS[c.source.value] && <Badge variant="secondary">{SOURCE_LABELS[c.source.value]}</Badge>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={styles.mobileLabel}>Canal / conta</span>
                      <ContactChannel contact={c} />
                    </td>
                    <td>
                      <span className={styles.mobileLabel}>Etapa</span>
                      {c.removedFromFunnel ? (
                        <RestoreDeal contactId={c.id} onRestored={refetch} />
                      ) : c.stageName ? (
                        <StageBadge name={c.stageName} color={c.stageColor} className={styles.stageBadge} />
                      ) : (
                        <span className="text-xs text-text-3">Sem negociação</span>
                      )}
                    </td>
                    <td>
                      <span className={styles.mobileLabel}>Prioridade</span>
                      {c.priority ? <PriorityBadge value={c.priority} /> : <span className="text-xs text-text-3">{c.stageName ? "Sem prioridade" : "Não se aplica"}</span>}
                    </td>
                    <td>
                      <span className={styles.mobileLabel}>Ações</span>
                      <div className={styles.actions} role="group" aria-label={`Ações para ${c.name}`}>
                        {c.hasConversation ? (
                          <Link
                            href={`/inbox?contact=${c.id}`}
                            aria-label="Abrir conversa"
                            title="Abrir conversa"
                            className={buttonVariants({ variant: "secondary", size: "icon" })}
                          >
                            <MessageSquareText size={16} />
                          </Link>
                        ) : (
                          <Button
                            variant="secondary"
                            size="icon"
                            disabled={!c.phone}
                            aria-label={
                              c.phone
                                ? "Iniciar conversa"
                                : "Contato sem telefone para iniciar conversa"
                            }
                            title={
                              c.phone
                                ? "Iniciar conversa"
                                : "Contato sem telefone para iniciar conversa"
                            }
                            className={
                              !c.phone
                                ? "disabled:pointer-events-auto disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                : undefined
                            }
                            onClick={() => {
                              if (c.phone) setEscribiendo(c);
                            }}
                          >
                            <Send size={16} />
                          </Button>
                        )}
                        {food&&<Link className={buttonVariants({variant:"ghost",size:"icon"})} title="Ver pedidos do contato" aria-label={`Ver pedidos de ${c.name}`} href={"/cardapios?contato="+encodeURIComponent(c.id)}><ShoppingBag size={16} aria-hidden/></Link>}
                        <Button variant="ghost" size="icon" title="Editar contato" aria-label={`Editar ${c.name}`} onClick={() => setEditing(c)}>
                          <Pencil size={15} />
                        </Button>
                        <Button variant="ghost" size="icon"
                          title={c.archivedAt ? "Desarquivar" : "Arquivar"} aria-label={c.archivedAt ? "Desarquivar" : "Arquivar"}
                          onClick={() => void patch(c.id, { archived: !c.archivedAt })}>
                          {c.archivedAt ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {!failed && pagination.total > 0 && (
          <nav aria-label="Paginação de contatos" className={styles.pagination}>
            <span className="text-muted-foreground">{(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)} de {pagination.total} {pagination.total === 1 ? "contato" : "contatos"}</span>
            <div className={pagination.pages === 1 ? "hidden md:flex items-center gap-2" : "flex flex-wrap items-center gap-2"}>
              <PageControls page={pagination.page} pages={pagination.pages}
                previous={<Button variant="outline" size="sm" disabled={loading || pagination.page <= 1} onClick={() => setPage(pagination.page - 1)}><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button variant="outline" size="sm" disabled={loading || pagination.page >= pagination.pages} onClick={() => setPage(pagination.page + 1)}><span>Próxima</span><PageRight aria-hidden/></Button>} />
            </div>
          </nav>
        )}

      </section>
      {editing && (
        <ProfileDialog
          intelligence={intelligence}
          billing={billing}
          contact={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void refetch();
            setEditing(null);
          }}
        />
      )}

      {escribiendo && (
        <CrmDialog title="Iniciar conversa" description={escribiendo.name} icon={MessageSquareText} onClose={() => setEscribiendo(null)}>
          <StartConversation
            contactId={escribiendo.id}
            onStarted={() => {
              const contactId = escribiendo.id;
              setEscribiendo(null);
              // La Bandeja resuelve por CONTACTO (`?contact=`), no por
              // conversación: con `?conversation=` no seleccionaría nada.
              router.push(`/inbox?contact=${contactId}`);
            }}
          />
        </CrmDialog>
      )}

      {importando && (
        <ImportContactsDialog
          onClose={() => setImportando(false)}
          onImported={() => void refetch()}
        />
      )}

      {creando && (
        <NewContactDialog
          onClose={() => setCreando(false)}
          onCreated={() => {
            setCreando(false);
            void refetch();
          }}
          onOpenExisting={(contactId) => {
            setCreando(false);
            router.push(`/contacts?contato=${encodeURIComponent(contactId)}`);
          }}
        />
      )}
    </div>
  );
}

function RestoreDeal({ contactId, onRestored }: { contactId: string; onRestored: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function restore() {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/restore-funnel`, { method: "POST" });
      if (!response.ok) throw Error();
      onRestored();
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <p className="text-xs text-text-3">Fora do funil</p>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void restore()}>
        {busy ? "Recolocando…" : "Recolocar no funil"}
      </Button>
      {error && <p role="alert" className="text-xs text-danger-text">Falha ao recolocar a negociação. Tente novamente.</p>}
    </div>
  );
}

function ContactChannel({ contact }: { contact: ContactDto }) {
  const channel = contact.channel;
  let label = "Não informado";
  let icon = null;
  if (channel && isChannel(channel)) {
    label = CHANNEL_LABEL[channel];
    icon = <ChannelBadge channel={channel} />;
  } else if (channel === "email") {
    label = "E-mail";
    icon = <Mail size={15} />;
  } else if (channel === "form") {
    label = "Formulário";
    icon = <ClipboardList size={15} />;
  }
  return (
    <div>
      <span className="flex items-center gap-1.5 text-sm font-medium">
        {icon && <span aria-hidden className="inline-flex text-brand-ink">{icon}</span>}
        {label}
      </span>
      {contact.accountName && <p className="mt-0.5 text-xs text-text-2">{contact.accountName}</p>}
    </div>
  );
}
