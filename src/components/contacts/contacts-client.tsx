"use client";
import { AcquisitionBadge } from "@/components/acquisition-badge";
import {SegmentSelector} from "@/components/label-segments"
import { Chips, useLabels } from "@/components/contact-labels";
import { DirectoryLabelFilter, BulkLabels } from "./directory-labels";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { StageBadge } from "@/components/pipeline/stage-badge";
import { BriefcaseBusiness } from "lucide-react";
import { ProfileDialog } from "./profile-dialog";

import { Fragment, useEffect, useRef, useState } from "react";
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
  ArrowDownUp,
  BookUser,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Download,
  Handshake,
  ListFilter,
  Plus,
  UserRoundPlus,
  Users,
} from "lucide-react";
import { CHANNEL_LABEL, isChannel } from "@/lib/channels";
import { ChannelBadge } from "@/components/channel-badge";
import styles from "./contacts-directory.module.css";
import type { ContactDto } from "@/lib/types";
import { formatPhone } from "@/lib/utils";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { useReloj } from "@/components/esperando/estado";
import { AvatarChannel } from "@/components/inbox/avatar-channel";
import { ContactAvatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SOURCE_LABELS, SOURCE_VALUES } from "@/server/contact-source";
import { PriorityBadge } from "@/components/pipeline/priority-picker";
import { ImportContactsDialog } from "./import-contacts-dialog";
import { NewContactDialog } from "./new-contact-dialog";
import { StartConversation } from "./start-conversation";

type DirectoryRow = ContactDto & {
  companyName?: string;
  ownerId?: string | null;
  ownerName?: string | null;
  lastContactAt?: string | null;
};
const views = [
  ["all", "Todos os contatos", Users, "Todos os contatos disponíveis"],
  ["negotiating", "Em negociação", Handshake, "Etapas abertas após a primeira etapa do funil"],
  ["customers", "Clientes", CircleCheck, "Negociações ganhas"],
  ["new", "Novos leads", UserRoundPlus, "Primeira etapa aberta de cada funil"],
] as const;

export function ContactsClient({
  intelligence = false, billing = false, initialContact = null, canExport = false, food = false,
  canEdit, canSeeChat, canStartChat, canSeeStages, canRestore,
}: {
  intelligence?: boolean; food?: boolean; billing?: boolean; initialContact?: ContactDto | null;
  canExport?: boolean; canEdit: boolean; canSeeChat: boolean; canStartChat: boolean;
  canSeeStages: boolean; canRestore: boolean;
}) {
  const router = useRouter();
  const now = useReloj(60000);
  const [segment,setSegment]=useState("");
  useEffect(()=>{setSegment(new URLSearchParams(location.search).get("segment")||"")},[])
  const labels=useLabels(),[checked,check]=useState<string[]>([]),[filterLabels,setFilterLabels]=useState<string[]>([])
  useEffect(()=>{const id=new URLSearchParams(location.search).get("etiqueta");if(id)setFilterLabels([id])},[])
  const [contacts, setContacts] = useState<DirectoryRow[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [view, setView] = useState<typeof views[number][0]>("all");
  const [source, setSource] = useState("");
  const [sort, setSort] = useState<"priority" | "asc" | "desc">("priority");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState(false);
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
    if (!canSeeStages) return;
    void (async () => {
      const res = await fetch("/api/pipeline/stages?include=funnels").catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as { stages: { id:string; name:string; funnelId:string }[]; funnels:{id:string;name:string}[] };
      const names = new Map(data.funnels.map(f => [f.id,f.name]));
      setStages(data.stages.map(s => ({id:s.id,label:(names.get(s.funnelId) || "Funil " + s.funnelId) + " · " + s.name})));
    })();
  }, [canSeeStages]);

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
      const params = new URLSearchParams({page:String(page), directory:"true"});
      if (view !== "all") params.set("view", view);
      if (source) params.set("source", source);
      if (sort !== "priority") params.set("sort", sort);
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
        setPhotos(data.photos ?? {});
        setExpanded(null);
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
  }, [page, query, stage, showArchived, reload, filterLabels, segment, view, sort, source]);

  async function patch(id: string, body: Record<string, unknown>) {
    setArchiveError(false);
    const result = await fetch(`/api/contacts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (result?.ok) void refetch();
    else setArchiveError(true);
  }

  const filterCount = Number(showArchived) + Number(stage !== "all") + Number(!!segment) + filterLabels.length;
  const exportHint = segment || filterLabels.length ?
    "Exporta contatos ativos do segmento e das etiquetas selecionados. A busca, as abas e os outros filtros não se aplicam." :
    "Exporta todos os contatos ativos disponíveis, independentemente da busca, das abas e dos filtros.";
  function resetFilters() {
    setPage(1);
    setQuery("");
    setStage("all");
    setShowArchived(false);
    setFilterLabels([]);
    setSegment("");
    setSource("");
    setView("all");
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className={styles.page}>
      <PageHeader
        className={styles.heading}
        title="Contatos"
        description="Consulte o histórico e continue o atendimento de cada cliente."
        actions={
          <>
            {canExport && (
              <Link
                href={"/api/contacts/export?" + new URLSearchParams([
                  ...filterLabels.map(id => ["label", id]), ...(segment ? [["segment", segment]] : []),
                ])}
                prefetch={false} download
                title={exportHint} aria-label={"Exportar CSV. " + exportHint}
                className={buttonVariants({ variant: "outline", size: "icon", className: styles.export })}
              ><Download size={16} aria-hidden /></Link>
            )}
            {canEdit && <>
              <Button variant="outline" title="Importar contatos" className={styles.import} onClick={() => setImportando(true)}>
                <Upload size={16} aria-hidden /><span>Importar</span>
              </Button>
              <Button onClick={() => setCreando(true)}>
                <Plus size={17} aria-hidden /> Novo contato
              </Button>
            </>}
          </>
        }
      />
      {canSeeStages && (
        <nav className={`wp-section-tabs ${styles.views}`} aria-label="Exibir contatos">
          {views.map(([value, label, Icon, hint]) => (
            <button key={value} type="button" title={hint} aria-pressed={view === value}
              onClick={() => {setView(value); setStage("all"); setPage(1);}}>
              <Icon size={16} aria-hidden />{label}
            </button>
          ))}
        </nav>
      )}
      <section aria-label="Diretório de contatos" className={styles.directory}>
        <div className={styles.tools}>
          <div className={styles.toolbar}>
            <h2 className={styles.directoryTitle}>
              <BookUser size={18} aria-hidden /> Diretório de contatos
              <span className="sr-only" aria-live="polite">{!loading && !failed && `${pagination.total} contatos encontrados`}</span>
            </h2>
            <div className={styles.search}>
              <Search size={16} aria-hidden />
              <Input
                ref={inputRef}
                placeholder="Nome ou telefone"
                type="search"
                aria-label="Buscar contato"
                defaultValue=""
                onChange={(e) => {setPage(1); setQuery(e.target.value);}}
              />
            </div>
            <label className={styles.originFilter} title="Origem cadastrada na ficha do contato">
              <ListFilter size={16} aria-hidden />
              <select aria-label="Origem cadastrada" value={source} onChange={e => {setPage(1); setSource(e.target.value);}}>
                <option value="">Todas as origens</option>
                {SOURCE_VALUES.map(value => <option key={value} value={value}>{SOURCE_LABELS[value]}</option>)}
                <option value="desconocida">Sem origem cadastrada</option>
              </select>
              <ChevronDown size={14} aria-hidden />
            </label>
            <button type="button" aria-label="Filtros de contatos" aria-controls="contact-filters"
              title="Etapas, segmentos, etiquetas e contatos arquivados"
              aria-expanded={filtersOpen} className={styles.toggle} onClick={() => setFiltersOpen(!filtersOpen)}>
              <SlidersHorizontal size={16} aria-hidden />
              {filterCount > 0 && <span className="wp-count">{filterCount}</span>}
            </button>
          </div>
          <div id="contact-filters" data-expanded={filtersOpen} className={styles.filters}>
            <div className={styles.advanced}>
              <div className={styles.selectors}>
                <SegmentSelector value={segment} onChange={id => {setPage(1); setSegment(id);}} />
                {stages.length > 0 && (
                  <select value={stage} onChange={(e) => {setPage(1); setStage(e.target.value);}}
                    aria-label="Filtrar por etapa do funil">
                    <option value="all">Todas as etapas</option>
                    {stages.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                )}
                <DirectoryLabelFilter data={labels} value={filterLabels}
                  onChange={ids => {setPage(1); setFilterLabels(ids);}} />
              </div>
              <div className={styles.filterActions}>
                <label className={styles.archiveFilter}>
                  <input type="checkbox" checked={showArchived} className="accent-primary"
                    onChange={(e) => {setPage(1); setShowArchived(e.target.checked);}} />
                  Ver arquivados
                </label>
                <Button variant="ghost" size="sm" onClick={resetFilters}>Limpar filtros</Button>
              </div>
            </div>
          </div>
          {checked.length > 0 && labels.edit && (
            <BulkLabels data={labels} ids={checked} clear={() => check([])}
              onApplied={() => {check([]); refetch();}} />
          )}
          {archiveError && <p role="alert" className="px-4 pb-2 text-sm text-danger-text">Não foi possível atualizar o contato.</p>}
        </div>
        <div ref={listRef} aria-busy={loading} className={styles.results}>
          {failed ? <p className="p-4 text-sm">Não foi possível carregar os contatos. <Button variant="ghost" onClick={refetch}>Tentar novamente</Button></p> : loading ? <p className="p-4 text-sm text-muted-foreground">Carregando contatos…</p> : contacts.length === 0 ? (
            filterCount || query.trim() || source || view !== "all" ? (
              <EmptyState
                icon={Search}
                className="h-full"
                title="Nenhum resultado"
                action={<Button variant="outline" onClick={resetFilters}>Limpar filtros</Button>}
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
            <table className={styles.table} aria-label="Lista de contatos" data-chat={canSeeChat}>
              <thead>
                <tr>
                  <th scope="col" aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : "none"}>
                    <button type="button" onClick={() => {
                      setSort(sort === "priority" ? "asc" : sort === "asc" ? "desc" : "priority");
                      setPage(1);
                    }} title={sort === "desc" ? "Voltar à ordem de prioridade" : "Ordenar por nome"}>
                      Contato <ArrowDownUp size={13} aria-hidden />
                    </button>
                  </th>
                  <th scope="col">Empresa e origem</th>
                  <th scope="col">{canSeeStages ? "Etapa e etiquetas" : "Etiquetas"}</th>
                  {canSeeChat && <><th scope="col">Responsável</th><th scope="col">Último contato</th></>}
                  <th scope="col"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {contacts.map(c => {
                  const open = expanded === c.id;
                  const owner = c.ownerName && c.ownerId ? (
                    <span className={styles.owner}>
                      <ContactAvatar seed={c.ownerId} name={c.ownerName} size="sm" src={photos[c.ownerId]} />
                      <span>{c.ownerName}</span>
                    </span>
                  ) : <span className="text-xs text-text-3">Sem responsável</span>;
                  const origin = (
                    <div className={styles.origin}>
                      {c.companyName ? <span title={c.companyName}>{c.companyName}</span> : <ContactChannel contact={c} />}
                      {c.acquisition && <AcquisitionBadge origin={c.acquisition} />}
                      {c.source && !(c.acquisition && (c.source.value === "anuncio" || c.source.value === "desconocida")) &&
                        <small>{SOURCE_LABELS[c.source.value]}</small>}
                    </div>
                  );
                  const label = (
                    <div className={styles.label}>
                      {c.archivedAt && <Badge variant="secondary">Arquivado</Badge>}
                      {canSeeStages && c.stageName && <StageBadge name={c.stageName} color={c.stageColor} className={styles.stageBadge} />}
                      <Chips data={labels} id={c.id} max={1} compact />
                    </div>
                  );
                  return (
                    <Fragment key={c.id}>
                      <tr className={styles.row} data-open={open}>
                        <td>
                          <div className={styles.identity}>
                            {labels.edit && labels.labels.length > 0 && (
                              <input type="checkbox" aria-label={"Selecionar " + c.name} checked={checked.includes(c.id)}
                                className="accent-primary" onChange={e => check(e.target.checked ? [...checked, c.id] : checked.filter(x => x !== c.id))} />
                            )}
                            <button type="button" className={styles.openProfile} onClick={() => setEditing(c)} aria-label={`Abrir ficha de ${c.name}`}>
                              <AvatarChannel channel={c.channel && isChannel(c.channel) ? c.channel : c.channel === "email" ? "email" : undefined}>
                                <CustomerAvatar name={c.name} seed={c.id} channel={c.channel} />
                              </AvatarChannel>
                              <span className={styles.name}>
                                <strong title={c.name}>{c.name}</strong>
                                <small>{formatPhone(c.phone)}</small>
                              </span>
                            </button>
                          </div>
                        </td>
                        <td className={styles.wide}>{origin}</td>
                        <td className={styles.status}>{label}</td>
                        {canSeeChat && <>
                          <td className={styles.wide}>{owner}</td>
                          <td className={styles.wide}><LastContact at={c.lastContactAt} now={now} /></td>
                        </>}
                        <td>
                          <div className={styles.actions} role="group" aria-label={`Ações para ${c.name}`}>
                            {canSeeStages && <Link className={styles.chat} href={"/contatos/servicos?contato=" + encodeURIComponent(c.id)} title="Serviços e negócios" aria-label={"Serviços e negócios de " + c.name}><BriefcaseBusiness size={16} aria-hidden /></Link>}
                            {canSeeChat && c.hasConversation ? (
                              <Link href={`/inbox?contact=${encodeURIComponent(c.id)}`}
                                aria-label="Abrir conversa" title="Abrir conversa" className={styles.chat}>
                                <MessageSquareText size={16} aria-hidden />
                              </Link>
                            ) : canStartChat && (
                              <button type="button" className={styles.chat} disabled={!c.phone}
                                aria-label={c.phone ? "Iniciar conversa" : "Contato sem telefone para iniciar conversa"}
                                title={c.phone ? "Iniciar conversa" : "Contato sem telefone para iniciar conversa"}
                                onClick={() => setEscribiendo(c)}>
                                <Send size={16} aria-hidden />
                              </button>
                            )}
                            <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : c.id)}
                              aria-label={`${open ? "Recolher" : "Ver"} detalhes de ${c.name}`}
                              title="Detalhes e ações do contato">
                              <ChevronRight size={16} aria-hidden />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr className={styles.extra}>
                          <td colSpan={canSeeChat ? 6 : 4}>
                            <div className={styles.summary}>
                              <div className={styles.narrow}>
                                {origin}
                                {canSeeChat && owner}
                                {canSeeChat && <LastContact at={c.lastContactAt} now={now} />}
                              </div>
                              {c.companyName && <ContactChannel contact={c} />}
                              {canSeeStages && (c.removedFromFunnel && canRestore ? <RestoreDeal contactId={c.id} onRestored={refetch} /> :
                                c.stageName ? <span>Prioridade {c.priority ? <PriorityBadge value={c.priority} /> : "não definida"}</span> :
                                <span>Ver negociações</span>)}
                              {c.aiPaused && <Badge variant="warning"><BotOff aria-hidden size={12} /> Sem agente</Badge>}
                              {c.notes && <p>{c.notes}</p>}
                              <div className={styles.extraActions}>
                                {food && <Link className={buttonVariants({variant:"outline", size:"sm"})}
                                  href={"/cardapios?contato="+encodeURIComponent(c.id)}>
                                  <ShoppingBag size={16} aria-hidden /> Pedidos
                                </Link>}
                                <Button variant="outline" size="sm" onClick={() => setEditing(c)}>
                                  <Pencil size={15} aria-hidden /> {canEdit ? "Editar contato" : "Ver ficha"}
                                </Button>
                                {canEdit && <Button variant="outline" size="sm" onClick={() => void patch(c.id, { archived: !c.archivedAt })}>
                                  {c.archivedAt ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
                                  {c.archivedAt ? "Desarquivar" : "Arquivar"}
                                </Button>}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {!failed && pagination.total > 0 && (
          <nav aria-label="Paginação de contatos" className={styles.pagination}>
            <span className="text-muted-foreground">{(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)} de {pagination.total} {pagination.total === 1 ? "contato" : "contatos"}</span>
            {pagination.pages > 1 && <div className={styles.pages}>
              <PageControls page={pagination.page} pages={pagination.pages}
                previous={<Button variant="outline" size="sm" disabled={loading || pagination.page <= 1} onClick={() => setPage(pagination.page - 1)}><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button variant="outline" size="sm" disabled={loading || pagination.page >= pagination.pages} onClick={() => setPage(pagination.page + 1)}><span>Próxima</span><PageRight aria-hidden/></Button>}>
                {pagination.pages <= 4 ? Array.from({length: pagination.pages}, (_, index) => (
                  <button key={index} type="button" disabled={loading}
                    aria-label={`Página ${index + 1}`}
                    aria-current={pagination.page === index + 1 ? "page" : undefined}
                    onClick={() => setPage(index + 1)}>{index + 1}</button>
                )) : undefined}
              </PageControls>
            </div>}
          </nav>
        )}

      </section>
      {editing && (
        <ProfileDialog
          services={canSeeStages}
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

function LastContact({ at, now }: { at?: string | null; now: number }) {
  if (!at) return <span className="text-xs text-text-3">Sem registro</span>;
  const date = new Date(at);
  const elapsed = Math.floor((now - date.getTime()) / 60000);
  const recent = elapsed >= 0 && elapsed < 60;
  const text = recent ? (elapsed ? `Há ${elapsed} min` : "Agora") :
    date.toDateString() === new Date(now).toDateString() ? "Hoje, " + date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) :
    date.toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: date.getFullYear() !== new Date(now).getFullYear() ? "numeric" : undefined });
  return <time className={styles.time} dateTime={at} title={date.toLocaleString("pt-BR")}>{text}</time>;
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
