"use client";
import {FencePanel} from "@/components/clientfence/panel";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  BotOff,
  MessageSquareText,
  Search,
  Send,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import type { ContactDto } from "@/lib/types";
import { formatPhone } from "@/lib/utils";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SOURCE_LABELS } from "@/server/contact-source";
import { PriorityBadge } from "@/components/pipeline/priority-picker";
import { ImportContactsDialog } from "./import-contacts-dialog";
import { NewContactDialog } from "./new-contact-dialog";
import { StartConversation } from "./start-conversation";

export function ContactsClient({billing=false}:{billing?:boolean}) {
  const router = useRouter();
  const [contacts, setContacts] = useState<ContactDto[]>([]);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("all");
  const [stages, setStages] = useState<string[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<ContactDto | null>(null);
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
      const res = await fetch("/api/pipeline/stages").catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as { stages: { name: string }[] };
      setStages(data.stages.map((s) => s.name));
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
      if (query.trim()) params.set("q", query.trim());
      if (stage !== "all") params.set("stage", stage);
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
  }, [page, query, stage, showArchived, reload]);

  async function patch(id: string, body: Record<string, unknown>) {
    await fetch(`/api/contacts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    void refetch();
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto p-3 sm:p-6 lg:px-8">
      <header className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">Contatos</h1><p className="mt-1 text-sm text-text-2">{loading ? "Carregando lista…" : failed ? "Lista indisponível" : pagination.total + (pagination.total === 1 ? " contato" : " contatos") + (query.trim() || stage !== "all" ? " nos filtros selecionados" : " na lista")}</p></div>
        <div className="flex flex-wrap items-center gap-2">

          <Button size="sm" onClick={() => setCreando(true)}>
            <UserPlus className="mr-1.5 h-4 w-4" strokeWidth={1.8} />
            Novo contato
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setImportando(true)}>
            <Upload className="mr-1.5 h-4 w-4" strokeWidth={1.8} />
            Importar
          </Button>
        </div>
      </header>
      <section aria-label="Diretório de contatos" className="flex min-h-52 flex-1 flex-col overflow-hidden rounded-2xl border bg-card">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b p-3 sm:gap-3 sm:px-5">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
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
              className="h-9 rounded-md border border-input bg-card px-2 text-sm"
            >
              <option value="all">Todas as etapas</option>
              {stages.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
          <div className="relative order-first w-full sm:mr-auto sm:w-auto">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              ref={inputRef}
              placeholder="Buscar por nome ou telefone…"
              aria-label="Buscar contato"
              defaultValue=""
              onChange={(e) => {setPage(1); setQuery(e.target.value);}}
              className="w-full pl-8 sm:w-72"
            />
          </div>
        </div>
      <div ref={listRef} aria-busy={loading} className="min-h-0 flex-1 overflow-y-auto">
        {failed ? <p>Não foi possível carregar os contatos. <Button variant="ghost" onClick={refetch}>Tentar novamente</Button></p> : loading ? <p className="text-sm text-muted-foreground">Carregando contatos…</p> : contacts.length === 0 ? (
          query.trim() || stage !== "all" ? (
            <EmptyState
              icon={Search}
              className="h-full"
              title="Nenhum resultado"
              description={
                <>
                  Nenhum contato encontrado{query.trim() ? ` para “${query.trim()}”` : ""}
                  {stage !== "all" ? ` na etapa “${stage}”` : ""}.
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
          <ul className="divide-y">
            {contacts.map((c) => (
              <li
                key={c.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-subtle md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] sm:px-5"
              >
                <CustomerAvatar name={c.name} seed={c.id} />
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{c.name}</p>
                  <p className="truncate text-xs text-text-2">{formatPhone(c.phone)}{c.notes ? ` · ${c.notes.slice(0,60)}` : ""}</p>
                </div>
                <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-1.5 empty:hidden md:col-start-auto md:empty:flex">
                    {c.accountName && <Badge variant="outline">{c.accountName}</Badge>}
                    {c.priority && <PriorityBadge value={c.priority} />}
                    {c.stageName && (
                      <Badge variant="outline">{c.stageName}</Badge>
                    )}
                    {c.archivedAt && (
                      <Badge variant="secondary">Arquivado</Badge>
                    )}
                    {c.aiPaused && (
                      <Badge
                        variant="warning"
                        title="Sua equipe atende este contato manualmente"
                      >
                        <BotOff className="mr-1 h-3 w-3" strokeWidth={1.8} />
                        Sem agente
                      </Badge>
                    )}
                    {/* Solo la fuente que alguien capturó: presentar una
                        deducción como dato la volvería un número inventado en
                        cuanto se cuente por fuente. */}
                    {c.source?.source === "capturada" && (
                      <Badge variant="secondary">
                        {SOURCE_LABELS[c.source.value]}
                      </Badge>
                    )}
                </div>
                <div className="col-start-2 flex flex-wrap items-center gap-1 rounded-xl bg-subtle px-1 md:col-start-auto md:ml-auto">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(c)}
                  >
                    Editar
                  </Button>
                  {/* A quien nunca escribió hay que abrirle la conversación con
                      una plantilla: es regla de Meta, no del CRM. */}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Iniciar conversa"
                    title="Iniciar conversa"
                    onClick={() => setEscribiendo(c)}
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                  <Link href={`/inbox?contact=${c.id}`}>
                    <Button variant="ghost" size="icon" aria-label="Abrir conversa">
                      <MessageSquareText className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={c.archivedAt ? "Desarquivar" : "Arquivar"}
                    onClick={() => void patch(c.id, { archived: !c.archivedAt })}
                  >
                    {c.archivedAt ? (
                      <ArchiveRestore className="h-4 w-4" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!failed && pagination.total > 0 && (
        <nav aria-label="Paginação de contatos" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-sm sm:px-6">
          <span className="text-muted-foreground">{(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)} de {pagination.total} {pagination.total === 1 ? "contato" : "contatos"}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={loading || pagination.page <= 1} onClick={() => setPage(pagination.page - 1)}>Anterior</Button>
            <span>Página {pagination.page} de {pagination.pages}</span>
            <Button variant="outline" size="sm" disabled={loading || pagination.page >= pagination.pages} onClick={() => setPage(pagination.page + 1)}>Próxima</Button>
          </div>
        </nav>
      )}

      </section>
      {editing && (
        <EditDialog
          billing={billing}
          contact={editing}
          onClose={() => setEditing(null)}
          onSave={async (patchBody) => {
            await patch(editing.id, patchBody);
            setEditing(null);
          }}
        />
      )}

      {escribiendo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Iniciar conversa"
        >
          <div className="w-full max-w-md rounded-lg border bg-popover p-4 shadow-pop">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="font-semibold">
                Enviar mensagem para {escribiendo.name}
              </h3>
              <Button variant="ghost" size="sm" onClick={() => setEscribiendo(null)}>
                Fechar
              </Button>
            </div>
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
          </div>
        </div>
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
            router.push(`/inbox?contact=${contactId}`);
          }}
        />
      )}
    </div>
  );
}

function EditDialog({
  billing,
  contact,
  onClose,
  onSave,
}: {
  billing:boolean;
  contact: ContactDto;
  onClose: () => void;
  onSave: (patch: { name: string; notes: string; aiPaused?: boolean }) => Promise<void>;
}) {
  const [name, setName] = useState(contact.name);
  const [notes, setNotes] = useState(contact.notes ?? "");
  const [aiPaused, setAiPaused] = useState(contact.aiPaused ?? false);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-overlay p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-lg border bg-popover p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-4 font-semibold">Editar contato</h3>
        <FencePanel key={contact.id} id={contact.id} name={contact.name}/>
        {billing && <Link className="mb-4 block text-sm text-brand-text underline" href={`/contacts/${contact.id}/faturamento`}>Dados de faturamento</Link>}
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="edit-name">
              Nome
            </label>
            <Input
              id="edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="edit-notes">
              Notas
            </label>
            <Textarea
              id="edit-notes"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          {/* 027 */}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={aiPaused}
              onChange={(e) => setAiPaused(e.target.checked)}
              className="mt-0.5 accent-primary"
            />
            <span>
              Atendimento sem agente
              <span className="block text-[11px] text-text-3">
                As mensagens chegam à caixa de entrada para atendimento pela sua equipe.
              </span>
            </span>
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!name.trim()}
            onClick={() =>
              void onSave({
                name: name.trim(),
                notes,
                // Solo si cambió: mandarlo siempre reescribiría el interruptor
                // de la Bandeja cada vez que alguien corrige un nombre.
                ...(aiPaused !== (contact.aiPaused ?? false) ? { aiPaused } : {}),
              })
            }
          >
            Salvar
          </Button>
        </div>
      </div>
    </div>
  );
}
