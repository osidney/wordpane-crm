"use client";
import { NewDealDialog } from "./new-deal";
import { dealSummary } from "@/lib/pipeline-deals";
import { BriefcaseBusiness, Repeat2, BadgeCheck } from "lucide-react";
import { ProfileDialog } from "@/components/contacts/profile-dialog";
import { useRouter } from "next/navigation";
import { AcquisitionBadge } from "@/components/acquisition-badge";
import {acquisitionText} from "@/lib/acquisition";
import {Megaphone as OriginIcon} from "lucide-react";
import { useRecordLinks, RecordBadges } from "@/components/record-labels";

import {createContext,useContext} from "react"
const LabelContext=createContext<(ReturnType<typeof useLabels> & {records:ReturnType<typeof useRecordLinks>})|null>(null)
import {useLabels,LabelFilter,Chips} from "@/components/contact-labels"
import { AgentMoves, MoveBadge, LiveMoves, MovePhotos } from "./agent-moves";
import { lastAgentMove, newAgentMoves, type StageMove } from "@/lib/stage-agent";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { TeamDirectory } from "@/lib/work-queue";
import { followupBuilderHref } from "@/lib/followup";
import { useEvents } from "@/components/use-events";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDndContext,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ArrowUpRight,
  CalendarClock,
  ChevronDown,
  Clock3,
  Flame,
  GripVertical,
  History,
  Flag,
  Plus,
  Inbox,
  MessagesSquare,
  FileText,
  Kanban,
  Layers3,
  List,
  ChartNoAxesCombined,
  MessageSquareText,
  Search,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  UserRound,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import type { LossReason, PriorityValue, StageDto } from "@/lib/types";
import { formatMoneyCents, sumable } from "@/lib/money";
import { matchesQuery } from "@/lib/search";
import { cn, initials } from "@/lib/utils";
import { cardOwner } from "@/lib/pipeline-owner";
import { PhotoOverlay } from "@/components/avatar";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { CHANNEL_LABEL } from "@/lib/channels";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { AvatarChannel } from "@/components/inbox/avatar-channel";
import { cardActivity, cardDeadline } from "./card-time";
import { StageManager } from "./stage-manager";
import { LossReasonDialog } from "./loss-reason-dialog";
import { RenameFunnel } from "./rename-funnel";
import { AmountDialog } from "./amount-dialog";
import { PRIORITY_LABELS } from "@/server/leads/priority";
import { LeadDrawer } from "./lead-drawer";
import styles from "./pipeline-board.module.css";

export type BoardLead = {
  dealTitle?: string | null;
  serviceName?: string | null;
  dealCycle?: "once" | "monthly";
  dealOwnerId?: string | null;
  dealOwnerName?: string | null;
  isPrimary?: boolean;
  serviceState?: "active" | "paused" | "ended";
  canReviewJourney?: boolean;
  canSeeServices?: boolean;
  contactArchived?: boolean;
  acquisition?: import("@/lib/acquisition").Acquisition;
  moves?: StageMove[];
  aiSuggestion?: boolean;
  canSchedule?: boolean;
  allowAudio?: boolean;
  uazapi?: boolean;
  additionalActions?: {id:string; nextAction:string; nextDue:string|null; nextOwner:string|null; reminderMinutes:number|null}[];
  reminderMinutes:number|null; nextAction:string|null; nextDue:string|null; nextOwner:string|null; nextOwnerName:string|null; nextVersion:number; conversationOwner:string|null;
  id: string;
  stageId: string;
  position: number;
  lastActivityAt: string | null;
  lastMessageAt?: string | null;
  conversationOwnerName?: string | null;
  owner?: ReturnType<typeof cardOwner>;
  contact: { formName?: string; accountName?: string; channel: import("@/lib/channels").Channel; id: string; name: string; phone: string | null };
  conversationId: string | null;
  amountCents: number | null;
  currency: string | null;
  priority: PriorityValue | null;
};

type Placement = "before" | "after";

type ColumnOrder = {
  stageId: string;
  leadId: string;
  targetId: string;
  placement: Placement;
};

const detectBoardCollision: CollisionDetection = (args) => {
  const pointer = args.pointerCoordinates;
  if (!pointer) return closestCenter(args);

  const stageHit = pointerWithin({
    ...args,
    droppableContainers: args.droppableContainers.filter((item) => item.data.current?.type === "stage"),
  })[0];

  if (!stageHit) return [];
  if (stageHit.id !== args.active.data.current?.stageId) return [stageHit];

  // Take the closest card vertically so the gap between cards is also a drop target.
  let closest: ReturnType<CollisionDetection>[number] | undefined;
  let closestDistance = Infinity;
  for (const card of args.droppableContainers) {
    if (card.data.current?.type !== "lead" || card.data.current.stageId !== stageHit.id) continue;
    const rect = args.droppableRects.get(card.id);
    if (!rect) continue;

    const distance = Math.max(rect.top - pointer.y, pointer.y - rect.bottom, 0);
    if (distance < closestDistance) {
      const placement: Placement = pointer.y < rect.top + rect.height / 2 ? "before" : "after";
      closestDistance = distance;
      closest = { id: card.id, data: { droppableContainer: card, value: distance, placement } };
    }
  }

  return closest ? [closest] : [stageHit];
};

function orderColumn(leads: BoardLead[], { stageId, leadId, targetId, placement }: ColumnOrder) {
  const column = leads.filter((lead) => lead.stageId === stageId).sort((a, b) => a.position - b.position);
  const lead = column.find((item) => item.id === leadId);
  const otherCards = column.filter((item) => item.id !== leadId);
  const anchorIndex = otherCards.findIndex((item) => item.id === targetId);
  if (!lead || anchorIndex < 0) return leads;

  otherCards.splice(anchorIndex + (placement === "after" ? 1 : 0), 0, lead);
  if (otherCards.every((item, index) => item.id === column[index]?.id)) return leads;

  const positions = new Map(otherCards.map(({ id }, index) => [id, index]));
  return leads.map((item) => {
    const position = positions.get(item.id);
    return position === undefined ? item : { ...item, position };
  });
}

function PipelineActions({ followupRules, manage }: { followupRules: boolean; manage: () => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!group.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <div ref={group} role="group" aria-label="Ações do funil de vendas" className={styles.actions}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          setOpen(false);
          trigger.current?.focus();
        }
      }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls="pipeline-tools"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), styles.actionToggle)}
        onClick={() => setOpen(!open)}>
        Ações <ChevronDown size={15} aria-hidden />
      </button>
      <div id="pipeline-tools" className={styles.tools} data-open={open}>
        {followupRules && (
          <Link href={followupBuilderHref} title="Construtor de follow-up"
            className={buttonVariants({ variant: "outline", size: "sm" })}>
            <RotateCcw size={15} aria-hidden /> Follow-up
          </Link>
        )}
        <Button type="button" variant="outline" size="sm" title="Gerenciar etapas"
          onClick={() => {
            if (open) trigger.current?.focus();
            setOpen(false);
            manage();
          }}>
          <Settings2 size={15} aria-hidden /> Etapas
        </Button>
      </div>
    </div>
  );
}

export function PipelineClient({initialContact,canDeal=false,initialLead=null,legal=false,followupRules=false,canRename=false,canCreate=false}:{initialContact?:string;canDeal?:boolean;canCreate?:boolean;canRename?:boolean;initialLead?:string|null;legal?:boolean;followupRules?:boolean}) {
  const router = useRouter();
  const [clientId, setClientId] = useState(initialContact ?? "");
  const [cycleFilter, setCycleFilter] = useState("all");
  const [newDeal, setNewDeal] = useState<{stage: string; contact?: BoardLead["contact"]}>();
  const [creating, setCreating] = useState<string | null>(null);
  const [asList, setAsList] = useState(false);
  const [team,setTeam]=useState<TeamDirectory>({members:[],current:""});
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | PriorityValue>("all");
  const tagData=useLabels(),[tag,setTag]=useState("");
  const [originFilter,setOriginFilter]=useState("all");
  const [lateOnly,setLateOnly]=useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanelId = useId();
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
  const records = useRecordLinks("lead", leads.map(l=>l.id).sort());
  const [activeLead, setActiveLead] = useState<BoardLead | null>(null);
  const [pendingOrder, setPendingOrder] = useState<ColumnOrder | null>(null);
  const savingOrder = useRef(false);
  const [reorderError, setReorderError] = useState(false);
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
  const selectedFunnel = funnels.find(f => f.id === activeFunnel);
  const stages=allStages.filter(s=>(s.funnelId??"principal")===activeFunnel);

  const [phone, setPhone] = useState(false);
  const [chosenStage, chooseStage] = useState("");
  const [moveFailed, setMoveFailed] = useState(false);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setPhone(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const mobileStage = stages.find(stage => stage.id === chosenStage) ?? stages[0];
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const snapshot = useRef<BoardLead[]>([]);
  const [photos, setPhotos] = useState<Record<string,string>>({});
  const [live, setLive] = useState<string[]>([]);
  useEffect(() => {
    if (!live.length) return;
    const timer = window.setTimeout(() => setLive([]), 8000);
    return () => window.clearTimeout(timer);
  }, [live]);
  const boardRequest = useRef(0);
  const refetch = useCallback(async () => {
    const request = ++boardRequest.current;
    const res = await fetch("/api/pipeline/board").catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as {
      funnels:{id:string;name:string}[];
      stages: StageDto[];
      leads: BoardLead[];
      agentPhotos?: Record<string,string>;
      ownerPhotos?: Record<string, string>;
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
    const moved = newAgentMoves(snapshot.current, data.leads);
    if (moved.length) setLive(prev => [...prev, ...moved].slice(-50));
    snapshot.current = data.leads;
    setPhotos(data.agentPhotos ?? {});
    setLeads(data.leads.map(lead => ({
      ...lead,
      owner: cardOwner(lead, data.ownerPhotos),
    })));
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
    const position = 1 + leads.reduce((lastPosition, lead) => (
      lead.stageId === overStage ? Math.max(lastPosition, lead.position) : lastPosition
    ), -1);
    const original = leads.find(lead => lead.id === leadId);
    setMoving(true);
    setMoveFailed(false);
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
    setMoving(false);
    if (!response?.ok) {
      setMoveFailed(true);
      if (original) setLeads(prev => prev.map(item => item.id === leadId && item.stageId === overStage
        ? { ...item, stageId: original.stageId, position: original.position } : item));
    } else if (phone) chooseStage(overStage);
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

  async function reorderLead(order: ColumnOrder) {
    if (savingOrder.current || orderColumn(filteredCurrent, order) === filteredCurrent) return;

    savingOrder.current = true;
    setPendingOrder(order);
    setReorderError(false);
    const { stageId, ...body } = order;
    const response = await fetch(`/api/pipeline/stages/${encodeURIComponent(stageId)}/reorder`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);

    if (response?.ok) {
      setLeads((current) => orderColumn(current, order));
    } else {
      setReorderError(true);
    }
    try {
      await refetch();
    } finally {
      savingOrder.current = false;
      setPendingOrder(null);
    }
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveLead(null);
    const leadId = String(event.active.id);
    const lead = leads.find((item) => item.id === leadId);
    const over = event.over;
    const overStage: unknown = over?.data.current?.stageId;
    if (!lead || !over || typeof overStage !== "string") return;

    if (lead.stageId === overStage) {
      const target = leads.find((item) => item.id === over.id);
      if (!target || target.id === leadId) return;
      const pointerPlacement: unknown = event.collisions?.find(({ id }) => id === over.id)?.data?.placement;
      const column = filteredCurrent.filter((item) => item.stageId === overStage).sort((a, b) => a.position - b.position);
      const placement = pointerPlacement === "before" || pointerPlacement === "after"
        ? pointerPlacement
        : column.indexOf(lead) < column.indexOf(target) ? "after" : "before";
      await reorderLead({ stageId: overStage, leadId, targetId: target.id, placement });
      return;
    }

    // Perder un trato exige motivo. Se pregunta ANTES de mover: si el dueño
    // cancela, la tarjeta ni siquiera parpadea fuera de su columna.
    const destino = stages.find((s) => s.id === overStage);
    if (destino?.kind === "lost") {
      setPendingLoss({ leadId, stageId: overStage, name: lead.dealTitle || lead.contact.name });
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
      setPendingLoss({ leadId, stageId, name: lead.dealTitle || lead.contact.name });
      return;
    }
    void moverLead(leadId, stageId);
  }

  const kinds = new Map(stages.map(stage => [stage.id, stage.kind]));
  const client = clientId ? leads.find(lead => lead.contact.id === clientId)?.contact : undefined;
  const current = (pendingOrder ? orderColumn(leads, pendingOrder) : leads)
    .filter(lead => kinds.has(lead.stageId) && (!clientId || lead.contact.id === clientId));
  const summary = dealSummary(current, stages, currency);
  const showCycles = !!clientId || current.some(item => item.dealTitle || item.dealCycle === "monthly");
  const open = current.filter(lead => kinds.get(lead.stageId) === "open");
  const late = current.filter(lead => lead.nextDue && Date.parse(lead.nextDue) < now);
  const value = totalesDeEtapa(open, currency);
  const openValue = open.length > value.sinMonto + value.otraMoneda + value.monthlyCount ? formatMoneyCents(value.totalCents, currency) : "—";

  const initialOpen = stages.find(stage => stage.kind === "open");
  const withValue = open.length - value.sinMonto - value.otraMoneda - value.monthlyCount;
  const average = withValue > 0 ? formatMoneyCents(Math.round(value.totalCents / withValue), currency) : "—";
  const today = new Date(now).toDateString();
  const dueToday = open.filter(row => [row,...(row.additionalActions ?? [])].some(action =>
    action.nextDue && new Date(action.nextDue).toDateString() === today));

  const advancedCount = [!showCycles && cycleFilter !== "all", originFilter !== "all", !!tag, owner !== "all", priorityFilter !== "all"]
    .filter(Boolean).length;
  const hasActiveFilters = advancedCount > 0 || cycleFilter !== "all" || !!query.trim() || lateOnly;

  function clearFilters() {
    setQuery("");
    setOwner("all");
    setCycleFilter("all");
    setPriorityFilter("all");
    setLateOnly(false);setTag("");setOriginFilter("all");
  }

  const cycleControl = (
    <div className={styles.filterSelect}>
      <Repeat2 aria-hidden className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"/>
      <select aria-label="Tipo de cobrança" value={cycleFilter} onChange={e => setCycleFilter(e.target.value)} className={styles.selectInput}>
        <option value="all">Todos os tipos</option>
        <option value="monthly">Recorrentes</option>
        <option value="once">Pontuais</option>
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-muted-foreground"/>
    </div>
  );

  const filteredCurrent = hasActiveFilters
    ? current.filter((lead) => {
        if (cycleFilter !== "all" && (lead.dealCycle ?? "once") !== cycleFilter) return false;
        if (originFilter === "prospect" ? !lead.acquisition?.prospect : originFilter !== "all" && lead.acquisition?.kind !== originFilter) return false;
        if(tag&&!tagData.links[lead.contact.id]?.includes(tag)&&!records?.links.get(lead.id)?.includes(tag))return false;
        if (
          query.trim() &&
          !matchesQuery(query, {
            text: [
              lead.contact.name,
              lead.serviceName,
              lead.dealTitle,
              lead.contact.accountName,
              lead.contact.formName,
              acquisitionText(lead.acquisition),
            ],
            phone: lead.contact.phone,
          })
        ) {
          return false;
        }
        const responsible = lead.dealOwnerId ? [lead.dealOwnerId] : [lead.nextOwner, lead.conversationOwner];
        if (owner === "mine" && (!team.current || !responsible.includes(team.current))) return false;
        if (owner === "unassigned" && responsible.some(Boolean)) return false;
        if (!["all", "mine", "unassigned"].includes(owner) && !responsible.includes(owner)) return false;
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
    <div className={styles.workspace}>
      <section aria-label="Controles do funil de vendas" className={styles.masthead}>
        <PageHeader
          className={styles.heading}
          icon={Kanban}
          title="Funis de vendas"
          description={client ? `Negociações de ${client.name} neste funil.` : "Acompanhe as oportunidades e planeje o próximo contato."}
          actions={<>
            <PipelineActions followupRules={followupRules} manage={() => setManaging(true)} />
            {canDeal && initialOpen && <Button onClick={() => setNewDeal({ stage: initialOpen.id, contact: client })}>
              <Plus size={16} aria-hidden />Nova negociação
            </Button>}
          </>}
        />
        <dl className={styles.indicators} aria-label="Indicadores do funil selecionado, antes dos filtros">
          <div><dt><Layers3 aria-hidden />Em aberto</dt><dd>{open.length} {open.length === 1 ? "negócio" : "negócios"}</dd></div>
          {showCycles ? <>
            <div><dt><Wallet aria-hidden />Potencial mensal</dt><dd>{formatMoneyCents(summary.monthlyOpen, currency)}</dd></div>
            <div><dt><BadgeCheck aria-hidden />Vendas pontuais</dt><dd>{formatMoneyCents(summary.onceWon, currency)}</dd></div>
            <div title="Negociações mensais ganhas e com serviço ativo"><dt><Repeat2 aria-hidden />Mensal contratado</dt><dd>{formatMoneyCents(summary.monthlyWon, currency)}</dd></div>
          </> : <>
          <div><dt><Wallet aria-hidden />Valor em negociação</dt><dd>{openValue}</dd></div>
          <div><dt><CalendarClock aria-hidden />Retornos hoje</dt><dd>{dueToday.length}</dd></div>
          <div title="Valor médio entre negociações abertas com valor na moeda da empresa"><dt><ChartNoAxesCombined aria-hidden />Ticket médio em aberto</dt><dd>{average}</dd></div>
          </>}
        </dl>
        <div role="region" aria-label="Filtros do funil de vendas" className={styles.filters}>
          {showCycles && <div className={cn(styles.filterStatus, styles.serviceToolbar)}>
            {clientId && <Button type="button" size="sm" variant="secondary" onClick={() => { setClientId(""); clearFilters(); }}>
              <span className="truncate">{client?.name ?? "Contato selecionado"}</span> · {current.length}
              <X size={14} aria-label="Ver todos os clientes" />
            </Button>}
            <span className="text-xs text-text-2">
              Pontual em aberto · {openValue} · Ticket médio pontual · {average} · Retornos hoje · {dueToday.length}
              {summary.unpriced > 0 && ` · ${summary.unpriced} sem valor`}
              {summary.otherCurrency > 0 && ` · ${summary.otherCurrency} em outra moeda fora dos totais`}
            </span>
            {cycleControl}
          </div>}
          <div className={styles.toolbar}>
            <div className={styles.funnelControl}>
              <label className={styles.funnelSelect} title={selectedFunnel?.name}>
                <Layers3 size={16} aria-hidden className="shrink-0 text-brand-text" />
                <span aria-hidden="true" className="truncate">
                  {selectedFunnel?.name ?? "Carregando…"}
                </span>
                <ChevronDown size={14} aria-hidden="true" className="ml-auto shrink-0 text-muted-foreground" />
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
              </label>
              {canRename && selectedFunnel && (
                <RenameFunnel compact key={selectedFunnel.id} funnel={selectedFunnel} onSaved={updated => {
                  setFunnels(previous => previous.map(item => item.id === updated.id ? updated : item));
                  void refetch();
                }} />
              )}
            </div>
            <div className={styles.search}>
              <Search
                aria-hidden
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cliente, serviço, telefone, campanha"
                aria-label="Buscar por nome, negociação, serviço, telefone ou campanha"
                className={cn("pl-8 shadow-none", query ? "pr-8" : "pr-2")}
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
            <Button
              type="button"
              variant="outline"
              className={styles.filterToggle}
              aria-expanded={filtersOpen}
              aria-controls={filterPanelId}
              onClick={() => setFiltersOpen(open => !open)}
            >
              <SlidersHorizontal size={16} aria-hidden />
              Filtros
              {advancedCount > 0 && <span>{advancedCount}</span>}
            </Button>
            <Button
              type="button"
              aria-pressed={lateOnly}
              onClick={() => setLateOnly((v) => !v)}
              variant="outline"
              className={cn(
                styles.overdue,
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
            </Button>
            <div role="group" className={styles.visual} aria-label="Exibição do funil">
              <button aria-label="Quadro" title="Quadro" aria-pressed={!asList} onClick={()=>setAsList(false)}><Kanban size={16}/></button>
              <button aria-label="Lista" title="Lista" aria-pressed={asList} onClick={()=>setAsList(true)}><List size={17}/></button>
            </div>
          </div>
          <div
            id={filterPanelId}
            role="group"
            aria-label="Filtros adicionais"
            className={styles.filterFields}
            hidden={!filtersOpen}
          >
            <LabelFilter data={tagData} value={tag} onChange={setTag} />
            {!showCycles && cycleControl}
            <div className={styles.filterSelect}>
              <UserRound
                aria-hidden
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
              />
              <select
                aria-label="Filtrar por responsável"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                className={styles.selectInput}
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

            <div className={styles.filterSelect}>
              <Flame
                aria-hidden
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
              />
              <select
                aria-label="Filtrar por prioridade"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as "all" | PriorityValue)}
                className={styles.selectInput}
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

            <div className={styles.filterSelect}>
              <OriginIcon aria-hidden className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"/>
              <select aria-label="Origem da negociação" value={originFilter} onChange={e=>setOriginFilter(e.target.value)} className={styles.selectInput}>
                <option value="all">Todas as origens</option>
                <option value="ad">Anúncio rastreado</option>
                <option value="manual">Anúncio informado</option>
                <option value="post">Publicação</option>
                <option value="prospect">Prospecção vinculada</option>
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-muted-foreground"/>
            </div>
          </div>
          {hasActiveFilters && (
            <div className={styles.filterStatus}>
              <span role="status" className="text-xs tabular-nums text-text-2">
                {filteredCurrent.length} de {current.length}
              </span>
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" />
                Limpar filtros
              </Button>
            </div>
          )}
        </div>
      </section>

      <MovePhotos.Provider value={photos}>
      <LiveMoves.Provider value={live}>
      <AgentMoves leads={filteredCurrent} open={setAbiertoId} />
      {reorderError && (
        <p role="alert" className={styles.reorderError}>Não foi possível salvar a ordem. Arraste o cartão novamente para tentar de novo.</p>
      )}
      {moveFailed && <p role="alert" className={styles.reorderError}>Não foi possível confirmar a mudança de etapa. Confira o quadro antes de tentar novamente.</p>}
      {!asList && phone && mobileStage && <label className={styles.stagePicker}>
        Etapa
        <select aria-label="Etapa do funil" value={mobileStage.id} onChange={event => chooseStage(event.target.value)}>
          {stages.map(stage => <option key={stage.id} value={stage.id}>
            {stage.name} ({filteredCurrent.filter(lead => lead.stageId === stage.id).length})
          </option>)}
        </select>
      </label>}
      {asList ? <div className={styles.dealList} aria-label="Lista de negociações">
        {filteredCurrent.length === 0 && <p className={styles.empty}>Nenhuma negociação encontrada.</p>}
        {stages.map(stage => {
          const rows = filteredCurrent.filter(l => l.stageId === stage.id).sort((a,b)=>a.position-b.position);
          if (!rows.length) return null;
          return <section key={stage.id}>
            <h2><span style={{background:stage.color || "var(--accent)"}}/>{stage.name} <small className="wp-count">{rows.length}</small></h2>
            {rows.map(lead=><button key={lead.id} type="button" onClick={()=>setAbiertoId(lead.id)}>
              <strong>{lead.dealTitle || lead.contact.name}{lead.dealTitle && <small>{lead.contact.name}</small>}</strong>
              <span>{lead.owner?.name || "Sem responsável"}</span>
              <span>{lead.nextAction || "Sem próxima ação"}{lead.nextDue &&
                <small data-late={Date.parse(lead.nextDue) < now}>{cardDeadline(lead.nextDue,now)}</small>}</span>
              <strong>{formatMoneyCents(lead.amountCents,lead.currency ?? currency) ?? "Sem valor"}{lead.dealCycle === "monthly" && <small>Mensal</small>}</strong>
              <ArrowUpRight size={16} aria-hidden/>
            </button>)}
          </section>;
        })}
      </div> : <div className={styles.boardScroll} aria-label="Quadro de negociações">
        <LabelContext.Provider value={{...tagData,records}}><DndContext
          sensors={sensors}
          collisionDetection={detectBoardCollision}
          accessibility={{
            screenReaderInstructions: {
              draggable: "Pressione Espaço para pegar a negociação, use as setas para mover e pressione Espaço de novo para soltar. Pressione Escape para cancelar.",
            },
            announcements: {
              onDragStart: () => "Negociação selecionada para mover.",
              onDragOver: ({ active, over }) => {
                if (!over || over.id === active.id) return;
                const target = over.data.current;
                return target?.type === "lead" ? `Perto de ${target.label}.` : `Etapa ${target?.label}.`;
              },
              onDragEnd: () => "Negociação solta.",
              onDragCancel: () => "Movimentação cancelada.",
            },
          }}
          onDragStart={onDragStart}
          onDragCancel={() => setActiveLead(null)}
          onDragEnd={(e) => void onDragEnd(e)}
        >
          <div className={styles.board}>
            {(phone && mobileStage ? [mobileStage] : stages).map((stage) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                create={canDeal && stage.kind==="open" ? () => setNewDeal({ stage: stage.id, contact: client }) : undefined}
                currency={currency}
                now={now}
                onEditAmount={setEditandoMonto}
                onOpen={(l) => setAbiertoId(l.id)}
                ordering={pendingOrder !== null || (phone && moving)}
                mobile={phone ? { stages, move: moverDesdeCajon } : undefined}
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
        </DndContext></LabelContext.Provider>
      </div>}
      </LiveMoves.Provider>
      </MovePhotos.Provider>

      {newDeal && <NewDealDialog
        initialStageId={newDeal.stage} contact={newDeal.contact}
        onClose={() => setNewDeal(undefined)}
        onNewContact={canCreate ? () => { setCreating(newDeal.stage); setNewDeal(undefined); } : undefined}
        onSaved={id => { setNewDeal(undefined); clearFilters(); setAbiertoId(id); void refetch(); }}
      />}
      {creating && <ProfileDialog initialStageId={creating}
        onClose={() => setCreating(null)}
        onExisting={contactId => {
          setCreating(null);
          const existing = leads.find(l=>l.contact.id===contactId);
          if (existing) setNewDeal({ stage: creating, contact: existing.contact });
          else router.push("/contacts?contato=" + encodeURIComponent(contactId));
        }}
        onSaved={(_, leadId) => {
          setCreating(null);
          clearFilters();
          if (leadId) setAbiertoId(leadId);
          void refetch();
        }}
      />}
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
          legal={legal}
          key={abierto.id}
          canDeal={canDeal && !abierto.contactArchived}
          allStages={allStages}
          related={leads.filter(item => item.contact.id === abierto.contact.id)}
          onOpenDeal={id => { clearFilters(); setAbiertoId(id); }}
          onShowClient={() => { chooseFunnel(activeFunnel); chooseStage(abierto.stageId); clearFilters(); setClientId(abierto.contact.id); }}
          team={team} onChanged={refetch} lead={abierto} destinations={allStages.filter(s=>s.kind==="open" && s.funnelId!==activeFunnel).map(s=>({id:s.id,name:(funnels.find(f=>f.id===s.funnelId)?.name??"Funil de vendas")+" · "+s.name}))}
          stages={stages}
          funnelName={funnels.find((f) => f.id === activeFunnel)?.name ?? "Funil de vendas"}
          currency={currency}
          now={now}
          onClose={() => { chooseFunnel(activeFunnel); chooseStage(abierto.stageId); }}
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
          leadName={editandoMonto.dealTitle || editandoMonto.contact.name}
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
  let monthlyCents = 0;
  let monthlyCount = 0;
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
    if (l.dealCycle === "monthly") {
      monthlyCents += l.amountCents;
      monthlyCount++;
    } else totalCents += l.amountCents;
  }
  return { totalCents, monthlyCents, monthlyCount, sinMonto, otraMoneda };
}

type MobileBoard = { stages: StageDto[]; move: (leadId: string, stageId: string) => void };

function StageColumn({
  create,
  stage,
  leads,
  currency,
  now,
  onEditAmount,
  onOpen,
  ordering, mobile,
}: {
  create?: () => void;
  mobile?: MobileBoard;
  stage: StageDto;
  leads: BoardLead[];
  currency: string;
  now: number;
  onEditAmount: (lead: BoardLead) => void;
  onOpen: (lead: BoardLead) => void;
  ordering: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: stage.id,
    data: { type: "stage", stageId: stage.id, label: stage.name },
  });
  const { totalCents, monthlyCents, monthlyCount, sinMonto, otraMoneda } = totalesDeEtapa(leads, currency);
  const hasTotal = leads.length > sinMonto + otraMoneda;
  const stageName = stage.name.trim().toLowerCase();
  const OpenStageIcon = stageName.startsWith("proposta") ? FileText
    : stageName.startsWith("em conversa") ? MessagesSquare : Inbox;

  return (
    <section
      ref={setNodeRef}
      aria-label={stage.name}
      data-kind={stage.kind}
      data-over={isOver}
      className={styles.stage}
      data-colored={!!stage.color}
      style={stage.color ? { "--stage-color": stage.color } as CSSProperties : undefined}
    >
      <header className={styles.stageHeader}>
        <div className={styles.stageTitle}>
          {stage.emoji ? <span aria-hidden>{stage.emoji}</span> : <>
          {stage.kind === "won" && <Trophy size={19} className="text-success-text" aria-hidden />}
          {stage.kind === "lost" && <XCircle size={19} className="text-text-3" aria-hidden />}
          {stage.kind === "open" && <OpenStageIcon size={19} aria-hidden />}
          </>}
          <h2>{stage.name}</h2>
          <span className={styles.stageCount} aria-label={`${leads.length} negociações`}>{leads.length}</span>
          {create && <button type="button" className={styles.add} aria-label={`Nova negociação em ${stage.name}`} onClick={create}><Plus size={16}/></button>}
        </div>
        {leads.length > 0 && (
          <div className={styles.stageTotal}>
            {hasTotal ? <span>{[
              leads.length > sinMonto + otraMoneda + monthlyCount && formatMoneyCents(totalCents, currency),
              monthlyCount > 0 && formatMoneyCents(monthlyCents, currency) + "/mês",
              sinMonto > 0 && sinMonto + " sem valor",
            ].filter(Boolean).join(" · ")}</span>
              : <span>Sem valor informado</span>}
            {otraMoneda > 0 && <small>{otraMoneda} em outra moeda, fora do total</small>}
          </div>
        )}
      </header>
      <div className={styles.stageLeads}>
        <SortableContext items={leads.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
          {leads.map((lead, index) => mobile ? (
            <div key={lead.id} data-lead-id={lead.id} onClick={() => onOpen(lead)}>
              <LeadCard lead={lead} currency={currency} now={now} onEditAmount={onEditAmount}>
              {mobile.stages.length > 1 && <select className={styles.moveStage}
                aria-label={`Mover etapa de ${lead.contact.name}`} value="" disabled={ordering}
                onClick={event => event.stopPropagation()}
                onChange={event => mobile.move(lead.id, event.target.value)}>
                <option disabled value="">Mover etapa</option>
                {mobile.stages.filter(item => item.id !== stage.id).map(item =>
                  <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>}
              </LeadCard>
            </div>
          ) : (
            <DraggableLead
              key={lead.id}
              lead={lead}
              currency={currency}
              now={now}
              onEditAmount={onEditAmount}
              onOpen={onOpen}
              ordering={ordering}
              index={index}
            />
          ))}
        </SortableContext>
        {leads.length === 0 && <p className={styles.empty}>Nenhuma negociação</p>}
        {create && <button type="button" className={styles.addDeal} onClick={create}><Plus size={15} />Adicionar negociação</button>}
      </div>
    </section>
  );
}

function DraggableLead({
  lead,
  currency,
  now,
  onEditAmount,
  onOpen,
  ordering,
  index,
}: {
  lead: BoardLead;
  currency: string;
  now: number;
  onEditAmount: (lead: BoardLead) => void;
  onOpen: (lead: BoardLead) => void;
  ordering: boolean;
  index: number;
}) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, isDragging } = useSortable({
    id: lead.id,
    data: { type: "lead", stageId: lead.stageId, label: lead.contact.name },
    disabled: ordering,
  });
  const { active, over, collisions } = useDndContext();
  const dropSide = over?.id === lead.id && active?.id !== lead.id && active?.data.current?.stageId === lead.stageId
    ? collisions?.[0]?.data?.placement ?? (active.data.current?.sortable?.index < index ? "after" : "before")
    : undefined;

  return (
    <div
      ref={setNodeRef}
      onPointerDown={(event) => {
        if (!(event.target instanceof Element && event.target.closest("[data-drag-handle]"))) {
          listeners?.onPointerDown?.(event);
        }
      }}
      onClick={() => onOpen(lead)}
      data-lead-id={lead.id}
      data-drop-side={dropSide}
      className={cn(styles.draggableLead, isDragging && "opacity-40")}
    >
      <LeadCard
        lead={lead}
        currency={currency}
        now={now}
        onEditAmount={onEditAmount}
        handle={
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Mover negociação de ${lead.contact.name}`}
            title="Mover negociação"
            data-drag-handle
            className={styles.dragHandle}
            onClick={(event) => event.stopPropagation()}
          >
            <GripVertical size={18} aria-hidden />
          </button>
        }
      />
    </div>
  );
}

function LeadCard({
  lead,
  currency,
  now,
  overlay = false,
  onEditAmount,
  handle, children,
}: {
  children?: ReactNode;
  lead: BoardLead;
  currency: string;
  now?: number;
  overlay?: boolean;
  onEditAmount?: (lead: BoardLead) => void;
  handle?: ReactNode;
}) {
  const isLate = Boolean(
    lead.nextDue && Date.parse(lead.nextDue) < (now ?? Date.now())
  );

  const reference = now ?? Date.now();
  const owner = lead.owner;
  const ownerLabel = owner?.name ?? (lead.dealOwnerId || lead.nextOwner || lead.conversationOwner
    ? "Responsável indisponível"
    : "Sem responsável");
  const activity = lead.isPrimary === false ? lead.lastActivityAt : lead.lastMessageAt ?? lead.lastActivityAt;
  const tagData = useContext(LabelContext);
  const heading = lead.dealTitle || lead.contact.name;
  const move = lastAgentMove(lead);
  const amount = lead.amountCents === null ? null : formatMoneyCents(lead.amountCents, lead.currency ?? currency) + (lead.dealCycle === "monthly" ? "/mês" : "");
  const channel = CHANNEL_LABEL[lead.contact.channel];
  const account = lead.contact.accountName?.trim();
  const accountShowsChannel = channel && account?.toLowerCase().startsWith(channel.toLowerCase());
  const origin = lead.conversationId ? [
    !accountShowsChannel && channel,
    account,
    lead.contact.formName && "Formulário: " + lead.contact.formName,
  ].filter(Boolean).join(" · ") : lead.contact.formName ? "Formulário · " + lead.contact.formName : "";

  return (
    <article className={styles.lead} data-late={isLate} data-overlay={overlay}>
      <div className={styles.leadIdentity}>
        {lead.dealTitle ? <span className={styles.serviceIcon} data-monthly={lead.dealCycle === "monthly"}>
          {lead.dealCycle === "monthly" ? <Repeat2 size={19} aria-hidden /> : <BriefcaseBusiness size={19} aria-hidden />}
        </span> : <AvatarChannel channel={lead.conversationId ? lead.contact.channel : undefined}>
          <CustomerAvatar name={lead.contact.name} seed={lead.contact.id} channel={lead.contact.channel} size="md" />
        </AvatarChannel>}
        <div className={styles.leadTitle}>
          {overlay ? <strong>{heading}</strong> : (
            <button type="button" aria-label={lead.dealTitle ? `Abrir negociação ${lead.dealTitle} de ${lead.contact.name}` : `Abrir negociação de ${lead.contact.name}`} title={heading}>{heading}</button>
          )}
          {lead.dealTitle ? <span title={lead.id}>Negociação #{lead.id.slice(-6).toUpperCase()}</span>
            : origin && <span title={origin}>{origin}</span>}
        </div>
        <div className={styles.leadTools}>
          {lead.conversationId && !overlay && (
            <Link
              href={`/inbox?contact=${lead.contact.id}`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              title="Abrir conversa"
              aria-label="Abrir conversa"
              className={styles.chatLink}
            ><MessageSquareText size={18} aria-hidden /></Link>
          )}
          {handle}
        </div>
      </div>

      {lead.dealTitle && <div className={styles.serviceContact}>
        <AvatarChannel channel={lead.conversationId ? lead.contact.channel : undefined}>
          <CustomerAvatar name={lead.contact.name} seed={lead.contact.id} channel={lead.contact.channel} size="sm" />
        </AvatarChannel>
        <div className="min-w-0"><strong>{lead.contact.name}</strong>{origin && <span title={origin}>{origin}</span>}</div>
      </div>}
      <div className={styles.leadBadges}>
        {lead.serviceState && lead.serviceState !== "active" &&
          <span className={styles.cycle}>{lead.serviceState === "paused" ? "Serviço pausado" : "Serviço encerrado"}</span>}
        <AcquisitionBadge origin={lead.acquisition} />
        <RecordBadges kind="lead" id={lead.id} records={tagData?.records} />
        {tagData && <Chips data={tagData} id={lead.contact.id} />}
      </div>
      {move && <MoveBadge move={move} />}
      {(amount || onEditAmount || lead.priority) && <div className={styles.leadValue}>
        {!overlay && onEditAmount ? (
          <button
            type="button"
            aria-label={`Editar valor de ${heading}`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onEditAmount(lead);
            }}
            data-empty={!amount}
          >
            {amount ? <>{amount}<ArrowUpRight size={15} aria-hidden /></> : <><Plus size={15} aria-hidden /> Adicionar valor</>}
          </button>
        ) : amount && <strong>{amount}</strong>}
        {lead.dealTitle && <span className={styles.cycle} data-monthly={lead.dealCycle === "monthly"}>
          {lead.dealCycle === "monthly" ? "Recorrente" : "Pontual"}
        </span>}
        {lead.priority && <span className={styles.priority} data-priority={lead.priority}>
          <Flag size={12} aria-hidden />{PRIORITY_LABELS[lead.priority]}
        </span>}
      </div>}

      {lead.nextAction && (
        <div className={styles.leadAction}>
          <small><CalendarClock size={15} aria-hidden /> {lead.additionalActions?.length ? "Próximas ações · " + (lead.additionalActions.length + 1) : "Próxima ação"}</small>
          <p>{lead.nextAction}</p>
          {lead.nextDue && <time dateTime={lead.nextDue} title={new Date(lead.nextDue).toLocaleString("pt-BR")}>
            {isLate && "Atrasada · "}{cardDeadline(lead.nextDue, reference)}
          </time>}
        </div>
      )}

      <footer className={styles.leadMeta}>
        <span className={styles.owner} title={owner ? `${owner.title} · ${owner.name}` : ownerLabel}>
          <span aria-hidden className={styles.ownerAvatar}>
            {owner ? <>{initials(owner.name)}<PhotoOverlay src={owner.photo} /></> : <UserRound size={15} />}
          </span>
          <span className="truncate">{ownerLabel}</span>
        </span>
        {activity && <time dateTime={activity} title={new Date(activity).toLocaleString("pt-BR")}>
          <History size={14} aria-hidden />
          <span>{lead.isPrimary !== false && lead.lastMessageAt ? "Última interação" : "Última atividade"} · {cardActivity(activity, reference)}</span>
        </time>}
      </footer>
      {lead.aiSuggestion && <span className={styles.aiLabel}><Sparkles size={14} aria-hidden /> Sugestão da IA</span>}
      {children}
    </article>
  );
}
