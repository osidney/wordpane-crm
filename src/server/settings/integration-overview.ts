import { CONNECTOR_META } from "@/lib/agenda-connectors";
import { AI_PROVIDER_PRESETS, OPENAI_BASE_URL, apiRoot, presetDeBaseUrl } from "@/lib/ai/presets";
import { audioProviderLabels } from "@/lib/audio/notes";
import { voiceModes, type VoiceSettings } from "@/lib/audio/voice-settings";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { getSettings } from "@/server/agenda/settings";
import { audioSettingsView } from "@/server/ai/audio-credentials";
import { vistaAjustesIa } from "@/server/ai/settings";
import { businessTimezone } from "@/server/analytics/period";
import { mailboxAdmin, mailboxes } from "@/server/mailbox/access";
import { modulesFor } from "@/server/modules/catalog";
import { apifyUsage } from "@/server/prospecting/apify";

type IntegrationStatus = "active" | "idle" | "attention";
export type IntegrationCard = {
  id: "provider" | "audio" | "voice" | "calendar" | "mailbox" | "research" | "sources";
  title: string;
  description: string;
  state: { label: string; tone: IntegrationStatus };
  facts?: { label: string; value: string }[];
  notice?: string;
  href?: string;
  action?: string;
};

function state(label: string, tone: IntegrationStatus = "idle") {
  return { label, tone };
}

async function aiCards(org: string, manage: boolean): Promise<IntegrationCard[]> {
  const sql = getSql();
  const [ai, audio, [voice]] = await Promise.all([
    vistaAjustesIa(org),
    audioSettingsView(org),
    sql<Pick<VoiceSettings, "mode" | "model">[]>`
      select settings->>'mode' as mode, settings->>'model' as model
      from ai_voice_settings where organization_id=${org}`,
  ]);
  const base = ai.credencial?.baseUrl ?? ai.respaldoEntorno?.baseUrl;
  const provider = base && (apiRoot(base) === apiRoot(OPENAI_BASE_URL)
    ? "OpenAI" : AI_PROVIDER_PRESETS[presetDeBaseUrl(base)].label);
  const model = ai.credencial?.modelo ?? ai.respaldoEntorno?.modelo;
  const transcriptionModel = `${audioProviderLabels[audio.speechProvider]} · ${audio.speechModel}`;
  const transcriptionNeedsKey = (audio.transcript || audio.summary) && !audio.credentials[audio.speechProvider];
  const summaryNeedsKey = audio.summary && !audio.credentials[audio.summaryProvider];
  return [
    {
      id: "provider", title: "Provedor de IA",
      description: "Modelo usado pelo agente e pelo avaliador do laboratório.",
      state: ai.activa ? state("Ativo", "active") : ai.credencial ? state("Pausado", "attention") : state("Sem provedor"),
      facts: provider && model ? [
        { label: "Provedor", value: provider },
        { label: "Modelo", value: model },
        { label: "Origem", value: ai.credencial ? "Credencial da empresa" : "Ambiente da instalação" },
      ] : undefined,
      notice: ai.credencial?.estado === "paused_invalid_token" ? "O provedor recusou a chave."
        : ai.credencial?.estado === "paused_no_credit" ? "O provedor informou saldo insuficiente." : undefined,
      href: manage ? "/settings/ai#provedor" : undefined, action: "Configurar provedor",
    },
    {
      id: "audio", title: "Transcrição e resumo",
      description: "Processa áudios recebidos e registra os resultados em notas internas.",
      state: transcriptionNeedsKey || summaryNeedsKey ? state("Chave pendente", "attention")
        : audio.transcript || audio.summary ? state("Ativo", "active") : state("Desativado"),
      facts: [
        { label: "Transcrição", value: audio.transcript ? transcriptionModel : audio.summary ? `${transcriptionModel} (para o resumo)` : "Desativada" },
        { label: "Resumo", value: audio.summary ? `${audioProviderLabels[audio.summaryProvider]} · ${audio.summaryModel}` : "Desativado" },
      ],
      href: manage ? "/settings/ai#audios" : undefined, action: "Configurar áudios",
    },
    {
      id: "voice", title: "Voz no WhatsApp",
      description: "Gera mensagens com o provedor de voz selecionado.",
      state: !voice ? state("Sem credencial") : voice.mode === "off" ? state("Desativado") : state("Ativo", "active"),
      facts: voice ? [
        { label: "Modelo", value: voice.model },
        { label: "Quando responder", value: voiceModes[voice.mode] },
      ] : undefined,
      href: manage ? "/settings/ai#voz" : undefined, action: "Configurar voz",
    },
  ];
}

async function sources(org: string, catalogAvailable: boolean, canManageAgent: boolean): Promise<IntegrationCard> {
  const [source] = await getSql()<{ entries: number; catalog: boolean }[]>`
    select (select count(*)::int from kb_entry where organization_id=${org}) as entries,
      exists(select 1 from agent_profile where organization_id=${org} and playbook->'catalog'='true'::jsonb) as catalog`;
  const entries = source?.entries ?? 0;
  const catalog = catalogAvailable && !!source?.catalog;
  return {
    id: "sources", title: "Fontes do agente",
    description: "Conteúdo de referência para orientar respostas e recomendações.",
    state: entries || catalog ? state("Disponível", "active") : state("Sem fontes"),
    facts: [
      { label: "Base de conhecimento", value: `${entries} ${entries === 1 ? "entrada" : "entradas"}` },
      { label: "Catálogo comercial", value: catalog ? "Permitido" : catalogAvailable ? "Desativado no agente" : "Módulo de propostas desativado" },
    ],
    href: canManageAgent ? "/agent" : undefined,
    action: "Abrir configurações do agente",
  };
}

async function calendarCard(org: string, manage: boolean, active: boolean): Promise<IntegrationCard> {
  const card: IntegrationCard = {
    id: "calendar", title: "Agenda e reuniões",
    description: "Horários de atendimento e conexões usadas nas reservas.",
    state: state("Módulo desativado"),
    href: manage ? "/settings/modules/calendar" : undefined, action: "Configurar agenda",
  };
  if (!active) return card;
  const [calendar, [google], [zoom]] = await Promise.all([
    getSettings(org),
    getSql()<{ status: string; calendarId: string }[]>`
      select status, calendar_id as "calendarId" from google_credentials where organization_id=${org}`,
    getSql()<{ status: string }[]>`select status from zoom_credentials where organization_id=${org}`,
  ]);
  const googleIssue = google?.status === "error";
  const zoomIssue = zoom?.status === "error";
  const selected = calendar.connector === "google" ? google : calendar.connector === "zoom" ? zoom : null;
  const needsConnection = calendar.connector !== "enlace-fijo" && !selected;
  const label = calendar.connector === "zoom" ? "Zoom" : CONNECTOR_META[calendar.connector].label;
  return {
    ...card, state: googleIssue || zoomIssue || needsConnection ? state("Conexão pendente", "attention") : state("Disponível", "active"),
    facts: [
      { label: "Conector dos agendamentos", value: label },
      { label: "Calendário do Google", value: !google ? "Sem conexão" : googleIssue ? "Revise a autorização" : google.calendarId === "primary" ? "Calendário principal" : google.calendarId },
      { label: "Zoom", value: !zoom ? "Sem conexão" : zoomIssue ? "Revise a autorização" : "Conectado" },
      { label: "Duração e fuso horário", value: `${calendar.slotMinutes} min · ${calendar.timezone}` },
    ],
  };
}

async function mailboxCard(session: SessionContext, active: boolean, timezone: string): Promise<IntegrationCard> {
  const manage = mailboxAdmin(session);
  const card: IntegrationCard = {
    id: "mailbox", title: "Caixa de e-mail",
    description: "Contas individuais e compartilhadas, com permissões de leitura e envio.",
    state: state("Módulo desativado"),
    href: manage ? "/settings/modules/mailbox" : active ? "/emails" : undefined,
    action: manage ? "Gerenciar contas e permissões" : "Abrir caixa de e-mail",
  };
  if (!active) return card;
  const boxes = await mailboxes(session);
  const failed = boxes.filter(box => box.error).length;
  const latest = boxes.reduce<number | null>((newest, box) => {
    const instant = timestamp(box.syncedAt);
    return instant !== null && (newest === null || instant > newest) ? instant : newest;
  }, null);
  return {
    ...card,
    state: failed ? state("Falha de sincronização", "attention") : boxes.length ? state("Contas ativas", "active") : state("Sem contas ativas para você"),
    facts: [
      { label: "Contas que você pode acessar", value: String(boxes.length) },
      { label: "Contas em que você pode enviar", value: String(boxes.filter(box => box.canSend).length) },
      ...(boxes.length ? [
        { label: "Última sincronização", value: latest === null ? "Aguardando sincronização" : dateLabel(latest, timezone) },
      ] : []),
    ],
    notice: failed ? `${failed} ${failed === 1 ? "conta precisa" : "contas precisam"} de atenção no IMAP.` : undefined,
  };
}

function timestamp(value: unknown): number | null {
  const instant = value instanceof Date ? value.getTime()
    : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(instant) ? instant : null;
}

function dateLabel(date: number, timeZone: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone }).format(date);
}

async function researchCard(org: string, manage: boolean, active: boolean, timezone: string): Promise<IntegrationCard> {
  const card: IntegrationCard = {
    id: "research", title: "Pesquisa de empresas",
    description: "Usa a conta Apify da empresa para buscar, enriquecer fichas e preparar briefings.",
    state: state("Módulo desativado"),
    href: manage ? "/settings/modules/prospecting" : undefined, action: "Configurar pesquisa",
  };
  if (!active) return card;
  const [usage, [latest]] = await Promise.all([
    apifyUsage(org),
    getSql()<{ status: string; completedAt: Date | string }[]>`
      select status, completed_at as "completedAt" from prospect_research_job
      where organization_id=${org} and completed_at is not null order by completed_at desc limit 1`,
  ]);
  const completedAt = timestamp(latest?.completedAt);
  const usd = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" });
  return {
    ...card,
    state: !usage.configured ? state("Apify sem credencial") : latest?.status === "failed"
      ? state("Último briefing com falha", "attention") : state("Apify configurado", "active"),
    facts: [
      ...(usage.configured ? [
        { label: "Limite por execução", value: usd.format(usage.maxChargeUsd) },
        { label: "Orçamento mensal comprometido", value: `${usd.format(usage.reservedUsd)} de ${usd.format(usage.monthlyBudgetUsd)}` },
      ] : []),
      ...(completedAt === null ? [] : [{ label: "Último briefing finalizado", value: dateLabel(completedAt, timezone) }]),
    ],
  };
}

export async function integrationOverview(session: SessionContext) {
  const org = session.organizationId;
  const manage = canUseModule(session, "settings", true);
  const [modules, timezone] = await Promise.all([modulesFor(org), businessTimezone(org)]);
  const calendar = modules.find(module => module.id === "calendar");
  const [providers, agentSources, schedule, email, research] = await Promise.all([
    aiCards(org, manage),
    canUseModule(session, "agent") ? sources(org, modules.some(module => module.id === "proposals" && module.active), manage && canUseModule(session, "agent", true)) : null,
    calendar && canUseModule(session, "calendar") ? calendarCard(org, manage, calendar.active) : null,
    canUseModule(session, "mailbox") ? mailboxCard(session, modules.some(module => module.id === "mailbox" && module.active), timezone) : null,
    canUseModule(session, "prospecting") ? researchCard(org, manage, modules.some(module => module.id === "prospecting" && module.active), timezone) : null,
  ]);
  return {
    providers,
    apps: [schedule, email].filter(card => card !== null),
    research: [research, agentSources].filter(card => card !== null),
  };
}
