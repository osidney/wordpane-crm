"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TeamDirectory } from "@/lib/work-queue";
import { useEvents } from "@/components/use-events";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  ChevronDown,
  Clock3,
  Flame,
  Kanban,
  Layers3,
  MessageSquareText,
  Search,
  Settings2,
  Trophy,
  UserRound,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import type { LossReason, PriorityValue, StageDto } from "@/lib/types";
import { formatMoneyCents, sumable } from "@/lib/money";
import { matchesQuery } from "@/lib/search";
import { cn } from "@/lib/utils";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { ChannelBadge } from "@/components/channel-badge";
import { CHANNEL_LABEL } from "@/lib/channels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { formatTime } from "@/components/inbox/helpers";
import { StageManager } from "./stage-manager";
import { LossReasonDialog } from "./loss-reason-dialog";
import { AmountDialog } from "./amount-dialog";
import { PriorityBadge } from "./priority-picker";
import { LeadDrawer } from "./lead-drawer";

export type BoardLead = {
  aiSuggestion?: boolean;
  reminderMinutes:number|null; nextAction:string|null; nextDue:string|null; nextOwner:string|null; nextOwnerName:string|null; nextVersion:number; conversationOwner:string|null;
  id: string;
  stageId: string;
  position: number;
  lastActivityAt: string | null;
  contact: { formName?: string; accountName?: string; channel: import("@/lib/channels").Channel; id: string; name: string; phone: string | null };
  conversationId: string | null;
  amountCents: number | null;
  currency: string | null;
  priority: PriorityValue | null;
};

export function PipelineClient({initialLead=null}:{initialLead?:string|null}) {
  const [team,setTeam]=useState<TeamDirectory>({members:[],current:""});
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | PriorityValue>("all");
  const [lateOnly,setLateOnly]=useState(false);
  const [now,setNow]=useState(Date.now);
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return ()=>clearInterval(timer);},[]);
  useEffect(() => {
    const typed = searchInputRef.current?.value ?? "";
    if (typed) setQuery(typed);
  }, []);
  const [funnels,setFunnels]=useState<{id:string;name:string}[]>([]);
  const [selection, setSelection] = useState<{ member: string; id: string } | null>(null);
  const funnel = funnels.find(f => f.id === selection?.id && selection.member === team.current)?.id
    ?? funnels[0]?.id ?? "principal";
  function chooseFunnel(id: string) {
    setAbiertoId(null);
    setSelection({ member: team.current, id });
    try {
      localStorage.setItem("pipeline:last-funnel:" + team.current, id);
    } catch { /* A seleção continua disponível nesta tela. */ }
  }
  const [allStages, setStages] = useState<StageDto[]>([]);
  const [currency, setCurrency] = useState("BRL");
  const [leads, setLeads] = useState<BoardLead[]>([]);
  const [activeLead, setActiveLead] = useState<BoardLead | null>(null);
  const [managing, setManaging] = useState(false);
  /** Arrastre hacia una etapa perdida, esperando el motivo. */
  const [pendingLoss, setPendingLoss] = useState<{
    leadId: string;
    stageId: string;
    name: string;
  } | null>(null);
  /** Tarjeta cuyo monto se está capturando. */
  const [editandoMonto, setEditandoMonto] = useState<BoardLead | null>(null);
  /**
   * Trato abierto en el cajón. Se guarda el ID y no el objeto: así el cajón
   * lee siempre del tablero y refleja al instante lo que se cambie desde
   * dentro, en vez de enseñar una copia que envejece.
   */
  const [abiertoId, setAbiertoId] = useState<string | null>(initialLead);
  const abierto = leads.find((l) => l.id === abiertoId) ?? null;

  const activeFunnel=allStages.find(s=>abierto && s.id===abierto.stageId)?.funnelId ?? funnel;
  const stages=allStages.filter(s=>(s.funnelId??"principal")===activeFunnel);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const boardRequest = useRef(0);
  const refetch = useCallback(async () => {
    const request = ++boardRequest.current;
    const res = await fetch("/api/pipeline/board").catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as {
      funnels:{id:string;name:string}[];
      stages: StageDto[];
      leads: BoardLead[];
      team:TeamDirectory;
      currency?: string;
    };
    if (request !== boardRequest.current) return;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("pipeline:last-funnel:" + data.team.current);
    } catch { /* O navegador pode bloquear o armazenamento local. */ }
    setSelection(previous => previous?.member === data.team.current
      ? previous : { member: data.team.current, id: saved ?? data.funnels[0]?.id ?? "principal" });
    setFunnels(data.funnels);
    setTeam(data.team);
    if (data.currency) setCurrency(data.currency);
    setStages(data.stages);
    setLeads(data.leads);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  useEvents({onLeadCreated: refetch, onPipelineUpdated:refetch, onReconnect: refetch});

  function onDragStart(event: DragStartEvent) {
    const lead = leads.find((l) => l.id === event.active.id);
    setActiveLead(lead ?? null);
  }

  async function moverLead(
    leadId: string,
    overStage: string,
    loss?: { reason: LossReason; note: string }
  ) {
    const position = leads.filter((l) => l.stageId === overStage).length;
    // Optimista + persistencia
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, stageId: overStage, position } : l))
    );
    const response = await fetch(`/api/pipeline/leads/${leadId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        stageId: overStage,
        position,
        ...(loss
          ? { lossReason: loss.reason, ...(loss.note ? { lossNote: loss.note } : {}) }
          : {}),
      }),
    }).catch(() => null);
    if (response?.ok && /proposta/i.test(stages.find(s => s.id === overStage)?.name ?? "")) setAbiertoId(leadId);
    void refetch();
  }

  async function guardarMonto(leadId: string, cents: number | null) {
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, amountCents: cents } : l))
    );
    await fetch(`/api/pipeline/leads/${leadId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      // Sin `stageId`: esto NO mueve la tarjeta, solo escribe el importe.
      body: JSON.stringify({ amountCents: cents }),
    }).catch(() => null);
    void refetch();
  }

  async function guardarPrioridad(leadId: string, priority: PriorityValue | null) {
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, priority } : l))
    );
    await fetch(`/api/pipeline/leads/${leadId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ priority }),
    }).catch(() => null);
    void refetch();
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveLead(null);
    const leadId = String(event.active.id);
    const overStage = event.over ? String(event.over.id) : null;
    if (!overStage) return;
    const lead = leads.find((l) => l.id === leadId);
    if (!lead || lead.stageId === overStage) return;

    // Perder un trato exige motivo. Se pregunta ANTES de mover: si el dueño
    // cancela, la tarjeta ni siquiera parpadea fuera de su columna.
    const destino = stages.find((s) => s.id === overStage);
    if (destino?.kind === "lost") {
      setPendingLoss({ leadId, stageId: overStage, name: lead.contact.name });
      return;
    }

    await moverLead(leadId, overStage);
  }

  /**
   * Cambiar de etapa desde el cajón. Entra por la MISMA puerta que el
   * arrastre: perder un trato exige motivo venga de donde venga, y duplicar
   * esa regla aquí sería tener dos sitios donde olvidarla.
   */
  function moverDesdeCajon(leadId: string, stageId: string) {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead || lead.stageId === stageId) return;
    const destino = stages.find((s) => s.id === stageId);
    if (destino?.kind === "lost") {
      setPendingLoss({ leadId, stageId, name: lead.contact.name });
      return;
    }
    void moverLead(leadId, stageId);
  }

  const kinds = new Map(stages.map(stage => [stage.id, stage.kind]));
  const current = leads.filter(lead => kinds.has(lead.stageId));
  const open = current.filter(lead => kinds.get(lead.stageId) === "open");
  const late = current.filter(lead => lead.nextDue && Date.parse(lead.nextDue) < now);
  const value = totalesDeEtapa(open, currency);
  const openValue = open.length > value.sinMonto + value.otraMoneda ? formatMoneyCents(value.totalCents, currency) : "—";

  const hasActiveFilters =
    query.trim().length > 0 ||
    owner !== "all" ||
    priorityFilter !== "all" ||
    lateOnly;

  function clearFilters() {
    setQuery("");
    setOwner("all");
    setPriorityFilter("all");
    setLateOnly(false);
  }

  const filteredCurrent = hasActiveFilters
    ? current.filter((lead) => {
        if (
          query.trim() &&
          !matchesQuery(query, {
            text: [
              lead.contact.name,
              lead.contact.accountName,
              lead.contact.formName,
            ],
            phone: lead.contact.phone,
          })
        ) {
          return false;
        }
        if (owner === "mine") {
          if (
            !team.current ||
            (lead.nextOwner !== team.current &&
              lead.conversationOwner !== team.current)
          ) {
            return false;
          }
        } else if (owner === "unassigned") {
          if (lead.nextOwner || lead.conversationOwner) return false;
        } else if (owner !== "all") {
          if (
            lead.nextOwner !== owner &&
            lead.conversationOwner !== owner
          ) {
            return false;
          }
        }
        if (priorityFilter !== "all" && lead.priority !== priorityFilter) {
          return false;
        }
        if (lateOnly && !(lead.nextDue && Date.parse(lead.nextDue) < now)) {
          return false;
        }
        return true;
      })
    : current;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto p-3 sm:p-6 lg:px-8">
      <PageHeader variant="featured"
        icon={Kanban}
        title="Pipeline"
        description="Acompanhe negociações, valores e próximas ações por etapa."
        actions={
          <Button variant="outline" size="sm" onClick={() => setManaging(true)}>
            <Settings2 className="h-4 w-4" /> Gerenciar etapas
          </Button>
        }
      />

      <div aria-label="Indicadores do funil selecionado" className="grid shrink-0 grid-cols-3 gap-2 text-xs sm:gap-3">
        {[
          {
            label: "Em aberto",
            value: open.length,
            Icon: Layers3,
            alert: false,
          },
          {
            label: "Valor em aberto",
            value: openValue,
            Icon: Wallet,
            alert: false,
          },
          {
            label: "Ações atrasadas",
            value: late.length,
            Icon: Clock3,
            alert: late.length > 0,
          },
        ].map(({ label, value, Icon, alert }) => (
          <div
            key={label}
            className={cn(
              "min-w-0 rounded-xl border p-2.5 sm:rounded-2xl sm:px-4 sm:py-3",
              alert
                ? "border-danger-soft bg-danger-tint text-danger-text"
                : "bg-card text-foreground"
            )}
          >
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  "hidden size-7 shrink-0 place-items-center rounded-lg sm:inline-grid",
                  alert
                    ? "border border-danger-soft bg-card text-danger-text"
                    : "bg-brand-tint text-brand-text"
                )}
              >
                <Icon className="size-4" />
              </span>
              <span
                className={cn(
                  "truncate font-medium",
                  alert ? "text-danger-text" : "text-text-2"
                )}
              >
                {label}
              </span>
            </div>
            <strong className="mt-1.5 block break-words text-base font-semibold leading-tight tabular-nums sm:mt-2 sm:text-2xl">
              {value}
            </strong>
          </div>
        ))}
      </div>

      <div
        role="region"
        aria-label="Filtros do pipeline"
        className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border bg-card p-2.5 sm:px-4 sm:py-3"
      >
        <label className="flex min-w-0 max-w-full items-center gap-2 text-xs font-semibold text-text-2">
          <span>Funil</span>
          <span className="relative inline-flex h-9 min-w-0 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground shadow-sm focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand-soft">
            <span aria-hidden="true" className="min-w-0 truncate">
              {funnels.find((f) => f.id === activeFunnel)?.name ?? "Carregando…"}
            </span>
            <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />
            <select
              aria-label="Funil de vendas"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              value={activeFunnel}
              onChange={(e) => chooseFunnel(e.target.value)}
              disabled={!funnels.length}
            >
              {funnels.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </span>
        </label>

        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome ou telefone…"
            aria-label="Buscar por nome ou telefone"
            className="pl-8 pr-8"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="relative inline-flex items-center">
          <UserRound
            aria-hidden
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
          />
          <select
            aria-label="Filtrar por responsável"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            className="h-9 appearance-none rounded-md border border-input bg-background pl-8 pr-7 text-xs font-medium text-foreground shadow-sm transition-[border-color,box-shadow] focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft"
          >
            <option value="all">Todos os responsáveis</option>
            <option value="mine">Minhas negociações</option>
            <option value="unassigned">Sem responsável</option>
            {team.members.length > 1 &&
              team.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-muted-foreground"
          />
        </div>

        <div className="relative inline-flex items-center">
          <Flame
            aria-hidden
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
          />
          <select
            aria-label="Filtrar por prioridade"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as "all" | PriorityValue)}
            className="h-9 appearance-none rounded-md border border-input bg-background pl-8 pr-7 text-xs font-medium text-foreground shadow-sm transition-[border-color,box-shadow] focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft"
          >
            <option value="all">Qualquer prioridade</option>
            <option value="alta">Alta</option>
            <option value="media">Média</option>
            <option value="baja">Baixa</option>
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-muted-foreground"
          />
        </div>

        <button
          type="button"
          aria-pressed={lateOnly}
          onClick={() => setLateOnly((v) => !v)}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold shadow-sm transition-[color,background-color,border-color,box-shadow] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft",
            lateOnly
              ? "border-danger-soft bg-danger-tint text-danger-text"
              : "border-input bg-background text-text-2 hover:bg-subtle hover:text-foreground"
          )}
        >
          <Clock3 className="h-3.5 w-3.5" aria-hidden />
          <span>Atrasadas</span>
          {late.length > 0 && (
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none",
                lateOnly
                  ? "bg-card text-danger-text"
                  : "bg-danger-tint text-danger-text"
              )}
            >
              {late.length}
            </span>
          )}
        </button>

        {hasActiveFilters && (
          <div className="flex items-center gap-2 sm:ml-auto">
            <span className="text-xs tabular-nums text-text-2">
              {filteredCurrent.length} de {current.length}
            </span>
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-3.5 w-3.5" />
              Limpar filtros
            </Button>
          </div>
        )}
      </div>

      {/* El tablero se arrastra en horizontal; en el teléfono cada columna
          se detiene en su sitio (snap) para no quedar a medio camino. */}
      <div className="min-h-64 flex-1 snap-x snap-mandatory overflow-x-auto pb-2 sm:snap-none">
        <DndContext
          sensors={sensors}
          onDragStart={onDragStart}
          onDragEnd={(e) => void onDragEnd(e)}
        >
          <div className="flex h-full gap-3">
            {stages.map((stage) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                currency={currency}
                now={now}
                onEditAmount={setEditandoMonto}
                onOpen={(l) => setAbiertoId(l.id)}
                leads={filteredCurrent
                  .filter((l) => l.stageId === stage.id)
                  .sort((a, b) => a.position - b.position)}
              />
            ))}
          </div>
          <DragOverlay>
            {activeLead ? (
              <LeadCard lead={activeLead} currency={currency} now={now} overlay />
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>

      {managing && (
        <StageManager
          stages={stages}
          onClose={() => setManaging(false)}
          onChanged={() => void refetch()}
        />
      )}

      {/* Va ANTES que los diálogos: con el mismo z-index, el que se pinta
          después queda encima, y el motivo de pérdida debe tapar al cajón. */}
      {abierto && (
        <LeadDrawer
          key={abierto.id}
          team={team} onChanged={refetch} lead={abierto} destinations={allStages.filter(s=>s.kind==="open" && s.funnelId!==activeFunnel).map(s=>({id:s.id,name:(funnels.find(f=>f.id===s.funnelId)?.name??"Funil")+" · "+s.name}))}
          stages={stages}
          funnelName={funnels.find((f) => f.id === activeFunnel)?.name ?? "Funil de vendas"}
          currency={currency}
          onClose={() => setAbiertoId(null)}
          onRemoved={(id) => {
            setLeads((current) => current.filter((lead) => lead.id !== id));
            setAbiertoId(null);
            void refetch();
          }}
          onMoveStage={(stageId) => moverDesdeCajon(abierto.id, stageId)}
          onAmount={(cents) => void guardarMonto(abierto.id, cents)}
          onPriority={(p) => void guardarPrioridad(abierto.id, p)}
        />
      )}

      {editandoMonto && (
        <AmountDialog
          leadName={editandoMonto.contact.name}
          currency={editandoMonto.currency ?? currency}
          amountCents={editandoMonto.amountCents}
          priority={editandoMonto.priority}
          onPriorityChange={(p) => {
            setEditandoMonto({ ...editandoMonto, priority: p });
            void guardarPrioridad(editandoMonto.id, p);
          }}
          onCancel={() => setEditandoMonto(null)}
          onSave={(cents) => {
            const leadId = editandoMonto.id;
            setEditandoMonto(null);
            void guardarMonto(leadId, cents);
          }}
        />
      )}

      {pendingLoss && (
        <LossReasonDialog
          leadName={pendingLoss.name}
          onCancel={() => setPendingLoss(null)}
          onConfirm={(reason, note) => {
            const { leadId, stageId } = pendingLoss;
            setPendingLoss(null);
            void moverLead(leadId, stageId, { reason, note });
          }}
        />
      )}
    </div>
  );
}

/**
 * Totales de una columna. Se calculan al pintar: un total guardado se
 * desincroniza en cuanto alguien mueve una tarjeta, y sumar unas decenas es
 * gratis. Todo en CENTAVOS enteros — el dinero jamás pasa por coma flotante.
 */
function totalesDeEtapa(leads: BoardLead[], businessCurrency: string) {
  let totalCents = 0;
  let sinMonto = 0;
  let otraMoneda = 0;

  for (const l of leads) {
    if (l.amountCents === null) {
      sinMonto++;
      continue;
    }
    if (!sumable({ amountCents: l.amountCents, currency: l.currency }, businessCurrency)) {
      otraMoneda++;
      continue;
    }
    totalCents += l.amountCents;
  }
  return { totalCents, sinMonto, otraMoneda };
}

function StageColumn({
  stage,
  leads,
  currency,
  now,
  onEditAmount,
  onOpen,
}: {
  stage: StageDto;
  leads: BoardLead[];
  currency: string;
  now: number;
  onEditAmount: (lead: BoardLead) => void;
  onOpen: (lead: BoardLead) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex h-full w-64 max-w-[85vw] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border bg-subtle transition-[box-shadow,border-color]",
        isOver && "border-brand ring-[3px] ring-brand-soft"
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b bg-card px-3 py-3">
        <span className="flex min-w-0 items-center gap-1.5 break-words text-sm font-semibold tracking-tight">
          {stage.kind === "won" && <Trophy className="h-3.5 w-3.5 text-primary" />}
          {stage.kind === "lost" && (
            <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          {stage.kind === "open" && <span className="size-2 shrink-0 rounded-full bg-brand" aria-hidden/>}
          {stage.name}
        </span>
        <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-text">
          {leads.length}
        </span>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-2">
        {leads.map((lead) => (
          <DraggableLead
            key={lead.id}
            lead={lead}
            currency={currency}
            now={now}
            onEditAmount={onEditAmount}
            onOpen={onOpen}
          />
        ))}
      </div>
      <StageFooter leads={leads} currency={currency} />
    </div>
  );
}

/** Cuánto dinero hay en esta etapa, y qué quedó fuera de la cuenta. */
function StageFooter({ leads, currency }: { leads: BoardLead[]; currency: string }) {
  const { totalCents, sinMonto, otraMoneda } = totalesDeEtapa(leads, currency);
  const conMonto = leads.length - sinMonto - otraMoneda;

  return (
    <div className="border-t bg-card px-3 py-2.5 text-xs">
      {conMonto === 0 ? (
        // Un "$0.00" aquí se lee como un error del sistema, no como un dato.
        <p className="text-muted-foreground">Nenhum valor informado</p>
      ) : (
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">
            Total{sinMonto > 0 ? ` · ${sinMonto} sem valor` : ""}
          </span>
          <span className="font-semibold tabular-nums">
            {formatMoneyCents(totalCents, currency)}
          </span>
        </div>
      )}
      {otraMoneda > 0 && (
        // Descartarlos en silencio haría que el total mintiera sin que nadie
        // pudiera notarlo.
        <p className="mt-0.5 text-warning-text">
          {otraMoneda} em outra moeda, fora do total
        </p>
      )}
    </div>
  );
}

function DraggableLead({
  lead,
  currency,
  now,
  onEditAmount,
  onOpen,
}: {
  lead: BoardLead;
  currency: string;
  now: number;
  onEditAmount: (lead: BoardLead) => void;
  onOpen: (lead: BoardLead) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      // Abrir y arrastrar conviven porque el sensor solo activa el arrastre a
      // los 6 px de movimiento: un clic quieto nunca llega a ser un arrastre.
      // Los controles de dentro de la tarjeta cortan la propagación, para que
      // tocar "+ monto" no abra además el cajón.
      onClick={() => onOpen(lead)}
      // dnd-kit ya deja el nodo con `role="button"` y `tabIndex`, pero un div
      // no dispara `click` con el teclado: sin esto, el cajón sería alcanzable
      // solo con el ratón.
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(lead);
        }
      }}
      aria-label={`Abrir negociação de ${lead.contact.name}`}
      className={cn(isDragging && "opacity-40")}
    >
      <LeadCard lead={lead} currency={currency} now={now} onEditAmount={onEditAmount} />
    </div>
  );
}

function LeadCard({
  lead,
  currency,
  now,
  overlay = false,
  onEditAmount,
}: {
  lead: BoardLead;
  currency: string;
  now?: number;
  overlay?: boolean;
  onEditAmount?: (lead: BoardLead) => void;
}) {
  const isLate = Boolean(
    lead.nextDue && Date.parse(lead.nextDue) < (now ?? Date.now())
  );

  return (
    <div
      className={cn(
        "cursor-grab rounded-xl border bg-card p-2.5 shadow-sm transition-shadow hover:shadow-md",
        isLate && "border-l-[3px] border-l-danger",
        overlay && "rotate-2 shadow-pop"
      )}
    >
      <div className="flex items-center gap-2">
        <CustomerAvatar
          name={lead.contact.name}
          seed={lead.contact.id}
          channel={lead.contact.channel}
          size="sm"
        />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">
          {lead.contact.name}
        </p>
        {lead.priority && (
          <span className="shrink-0">
            <PriorityBadge value={lead.priority} />
          </span>
        )}
        {lead.conversationId && (
          <Link
            href={`/inbox?contact=${lead.contact.id}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            title="Abrir conversa"
            aria-label="Abrir conversa"
            className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <MessageSquareText className="h-4 w-4" />
          </Link>
        )}
      </div>

      {(lead.conversationId || lead.contact.formName) && (
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-text-2">
          {lead.conversationId ? (
            <>
              <span className="shrink-0">
                <ChannelBadge channel={lead.contact.channel} />
              </span>
              <span className="truncate">
                {CHANNEL_LABEL[lead.contact.channel]}
                {lead.contact.accountName ? ` · ${lead.contact.accountName}` : ""}
                {lead.contact.formName ? ` · Formulário: ${lead.contact.formName}` : ""}
              </span>
            </>
          ) : (
            <span className="truncate text-brand-text">
              Formulário · {lead.contact.formName}
            </span>
          )}
        </div>
      )}

      {lead.aiSuggestion && <span className="mt-2 inline-flex rounded-full bg-brand-tint px-2 py-0.5 text-xs font-medium text-brand-text">Sugestão da IA</span>}
      {lead.nextAction && lead.nextDue && (
        <div
          className={cn(
            "mt-2 rounded-lg px-2 py-1 text-[11px]",
            isLate
              ? "bg-danger-tint text-danger-text"
              : "bg-subtle text-foreground"
          )}
        >
          <p className="truncate font-medium" title={lead.nextAction}>
            {lead.nextAction}
          </p>
          <p className={cn("truncate", isLate ? "text-danger-text" : "text-text-2")}>
            {isLate ? "Atrasada · " : ""}
            {new Date(lead.nextDue).toLocaleString("pt-BR", {
              dateStyle: "short",
              timeStyle: "short",
            })}
            {" · "}
            {lead.nextOwnerName ?? "Sem responsável"}
          </p>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 border-t pt-1.5 text-[11px]">
        <span className="truncate text-muted-foreground">
          {lead.lastActivityAt
            ? formatTime(lead.lastActivityAt)
            : "Sem atividade"}
        </span>
        {!overlay && onEditAmount ? (
          <button
            type="button"
            // `stopPropagation` en pointerdown: sin esto, tocar el monto empieza
            // un arrastre y el diálogo nunca abre.
            onPointerDown={(e) => e.stopPropagation()}
            // También en `click`: sin esto, tocar el monto abriría además el
            // cajón, porque el evento sigue subiendo hasta la tarjeta.
            onClick={(e) => {
              e.stopPropagation();
              onEditAmount(lead);
            }}
            className={cn(
              "shrink-0 rounded px-1.5 py-0.5 text-right text-xs tabular-nums transition-colors hover:bg-accent",
              lead.amountCents === null
                ? "text-text-3 hover:text-foreground"
                : "font-semibold text-foreground"
            )}
          >
            {lead.amountCents === null
              ? "+ valor"
              : formatMoneyCents(lead.amountCents, lead.currency ?? currency)}
          </button>
        ) : lead.amountCents !== null ? (
          <span className="shrink-0 text-xs font-semibold tabular-nums">
            {formatMoneyCents(lead.amountCents, lead.currency ?? currency)}
          </span>
        ) : null}
      </div>
    </div>
  );
}
