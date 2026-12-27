/**
 * 069 — Herramientas del MCP de WordPane CRM (puerto de la edición en la nube).
 *
 * Cada herramienta es una LLAMADA a la API v1, no una reimplementación: se
 * arma una petición con la misma llave y se le pasa al mismo handler que
 * sirve `/api/v1/*` (que a su vez es el mismo que usa la pantalla). Así el
 * MCP hereda tal cual el aislamiento por organización, los permisos de la
 * llave, el límite por minuto y la bitácora de uso; aquí solo se traduce
 * entre «argumentos de herramienta» y «petición HTTP».
 */
import { integrationAllows } from "@/lib/integration-permissions";
import type { ApiScope } from "@/server/api-v1/llaves";
import * as proposals from "@/app/api/v1/proposals/route";
import * as prospecting from "@/app/api/v1/prospecting/route";
import * as tasks from "@/app/api/v1/tasks/route";
import * as bookings from "@/app/api/v1/bookings/route";
import * as contacts from "@/app/api/v1/contacts/route";
import * as contact from "@/app/api/v1/contacts/[id]/route";
import * as conversations from "@/app/api/v1/conversations/route";
import * as messages from "@/app/api/v1/conversations/[id]/messages/route";
import * as notes from "@/app/api/v1/conversations/[id]/notes/route";
import * as lead from "@/app/api/v1/leads/[id]/route";
import * as me from "@/app/api/v1/me/route";
import * as stages from "@/app/api/v1/pipeline/stages/route";
import { HERRAMIENTAS_CONFIGURACION } from "./configuracion";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Args = Record<string, unknown>;

/** Lo que una herramienta le pide a la API v1. */
export type Llamada = {
  handler: Handler;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  params?: Record<string, string>;
  query?: Record<string, string | undefined>;
  body?: unknown;
  /** Recorta la respuesta antes de dársela al modelo (listas largas). */
  recortar?: (json: unknown) => unknown;
};

export type Herramienta = {
  name: string;
  title: string;
  description: string;
  /** Permiso de llave que exige; `tools/list` oculta las que la llave no puede usar. */
  scope: Exclude<ApiScope, "send">;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  armar: (args: Args) => Llamada;
};

const h = (fn: unknown) => fn as Handler;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
/** Solo copia las claves que el modelo sí mandó: PATCH distingue «no tocar» de `null`. */
function solo(args: Args, claves: string[]) {
  const out: Args = {};
  for (const k of claves) if (k in args && args[k] !== undefined) out[k] = args[k];
  return out;
}
function limite(v: unknown, def: number, max: number) {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : def;
  return Math.min(Math.max(n, 1), max);
}
const id = (descripcion: string) => ({ type: "string", description: descripcion });

const OPERATIVAS: Herramienta[] = [
  {
    name: "whoami",
    title: "Identificar minha conexão",
    description:
      "Consulte a empresa vinculada à conexão, as permissões e o limite de solicitações por minuto.",
    scope: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: () => ({ handler: h(me.GET), method: "GET", path: "/api/v1/me" }),
  },
  {
    name: "search_contacts",
    title: "Buscar contatos",
    description:
      "Busque contatos por nome, sem diferenciar acentos ou maiúsculas, ou por telefone com pelo menos três dígitos. Você também pode filtrar por etapa.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Nome ou parte do telefone" },
        stage: { type: "string", description: "Nome exato da etapa (consulte list_pipeline_stages)" },
        includeArchived: { type: "boolean", description: "Incluir contatos arquivados" },
        limit: { type: "integer", minimum: 1, maximum: 200, description: "Máximo de resultados (padrão de 50)" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => ({
      handler: h(contacts.GET),
      method: "GET",
      path: "/api/v1/contacts",
      query: { q: str(a.query), stage: str(a.stage), archived: a.includeArchived === true ? "true" : undefined },
      recortar: recortarLista("contacts", limite(a.limit, 50, 200)),
    }),
  },
  {
    name: "get_contact",
    title: "Ver contato",
    description:
      "Consulte dados do contato, observações, etapa, ID da oferta para move_lead e anúncio de origem, quando disponível.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: { contactId: id("ID do contato (começa com ct_)") },
      required: ["contactId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => ({ handler: h(contact.GET), method: "GET", path: `/api/v1/contacts/{id}`, params: { id: String(a.contactId) } }),
  },
  {
    name: "create_contact",
    title: "Criar contato",
    description:
      "Cadastre um contato e sua oferta no funil de vendas. Informe o telefone com código do país. O cadastro não envia mensagens.",
    scope: "operate",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", maxLength: 120 },
        phone: { type: "string", pattern: "^\\d{7,15}$", description: "Apenas dígitos, incluindo DDI e DDD. Ex.: 5511999999999" },
        notes: { type: "string", maxLength: 4000 },
        source: { type: "string", enum: ["anuncio", "organico", "referido", "conocido", "otro"], description: "Origem do contato" },
        stageId: { type: "string", description: "Etapa inicial (consulte list_pipeline_stages). O padrão é a primeira etapa." },
      },
      required: ["name", "phone"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    armar: (a) => ({
      handler: h(contacts.POST),
      method: "POST",
      path: "/api/v1/contacts",
      body: solo(a, ["name", "phone", "notes", "source", "stageId"]),
    }),
  },
  {
    name: "update_contact",
    title: "Editar contato",
    description:
      "Altere nome e observações, arquive ou desarquive o contato ou pause e retome a IA com aiPaused. Envie apenas os campos a alterar.",
    scope: "operate",
    inputSchema: {
      type: "object",
      properties: {
        contactId: id("ID do contato"),
        name: { type: "string", maxLength: 120 },
        notes: { type: ["string", "null"], maxLength: 4000, description: "Substitui as observações. Use null para apagá-las" },
        archived: { type: "boolean" },
        aiPaused: { type: "boolean", description: "true pausa as respostas da IA para este contato. false retoma o atendimento." },
      },
      required: ["contactId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    armar: (a) => ({
      handler: h(contact.PATCH),
      method: "PATCH",
      path: `/api/v1/contacts/{id}`,
      params: { id: String(a.contactId) },
      body: solo(a, ["name", "notes", "archived", "aiPaused"]),
    }),
  },
  {
    name: "list_conversations",
    title: "Listar conversas",
    description:
      "Consulte as conversas da mais recente à mais antiga, com contato, etapa, janela de atendimento e status da IA.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: {
        contactId: id("Apenas as conversas deste contato"),
        esperando: { type: "boolean", description: "true lista as conversas que aguardam a equipe, começando pela espera mais longa" },
        since: { type: "string", format: "date-time", description: "Apenas conversas alteradas após esta data e hora em formato ISO" },
        limit: { type: "integer", minimum: 1, maximum: 200, description: "Máximo de resultados (padrão de 30)" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => {
      const contactId = str(a.contactId);
      return {
        handler: h(conversations.GET),
        method: "GET",
        path: "/api/v1/conversations",
        query: { since: str(a.since), filter: a.esperando === true ? "esperando" : undefined },
        recortar: recortarLista("conversations", limite(a.limit, 30, 200), (c) =>
          !contactId || (c as { contact?: { id?: string } }).contact?.id === contactId
        ),
      };
    },
  },
  {
    name: "read_conversation",
    title: "Ler conversa",
    description:
      "Consulte as últimas mensagens do cliente, da equipe e da IA, em ordem cronológica. Use a caixa de entrada para responder.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: {
        conversationId: id("ID da conversa (começa com cv_)"),
        since: { type: "string", format: "date-time", description: "Apenas mensagens posteriores a esta data e hora em formato ISO" },
        limit: { type: "integer", minimum: 1, maximum: 500, description: "Quantidade de mensagens recentes (padrão de 50)" },
      },
      required: ["conversationId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => ({
      handler: h(messages.GET),
      method: "GET",
      path: `/api/v1/conversations/{id}/messages`,
      params: { id: String(a.conversationId) },
      query: { since: str(a.since) },
      recortar: recortarLista("messages", limite(a.limit, 50, 500), undefined, "ultimos"),
    }),
  },
  {
    name: "list_notes",
    title: "Ver notas internas",
    description: "Notas internas da equipe sobre a conversa, visíveis apenas no CRM.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: { conversationId: id("ID da conversa") },
      required: ["conversationId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => ({ handler: h(notes.GET), method: "GET", path: `/api/v1/conversations/{id}/notes`, params: { id: String(a.conversationId) } }),
  },
  {
    name: "add_note",
    title: "Escrever nota interna",
    description: "Adicione à conversa uma nota interna visível apenas para a equipe.",
    scope: "operate",
    inputSchema: {
      type: "object",
      properties: { conversationId: id("ID da conversa"), text: { type: "string", minLength: 1 } },
      required: ["conversationId", "text"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    armar: (a) => ({
      handler: h(notes.POST),
      method: "POST",
      path: `/api/v1/conversations/{id}/notes`,
      params: { id: String(a.conversationId) },
      body: { texto: a.text },
    }),
  },
  {
    name: "list_pipeline_stages",
    title: "Etapas do funil de vendas",
    description: "Etapas em ordem, com ID para move_lead e create_contact e tipo (kind: open, won ou lost).",
    scope: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: () => ({ handler: h(stages.GET), method: "GET", path: "/api/v1/pipeline/stages" }),
  },
  {
    name: "move_lead",
    title: "Mover oferta para outra etapa",
    description:
      "Mova a oferta para outra etapa ou altere o valor e a prioridade. Obtenha leadId em get_contact. Ao marcar uma perda, informe o motivo.",
    scope: "operate",
    inputSchema: {
      type: "object",
      properties: {
        leadId: id("ID da oferta (campo lead.id de get_contact)"),
        stageId: { type: "string", description: "Etapa de destino (consulte list_pipeline_stages)" },
        lossReason: { type: "string", enum: ["precio", "no_es_perfil", "sin_presupuesto", "eligio_otro", "nunca_contesto", "otro"] },
        lossNote: { type: "string", maxLength: 500 },
        amountCents: { type: ["integer", "null"], minimum: 0, description: "Valor em centavos (R$ 1.500,00 = 150000)" },
        currency: { type: ["string", "null"], minLength: 3, maxLength: 3, description: "Código ISO, por exemplo BRL" },
        priority: { type: ["string", "null"], enum: ["alta", "media", "baja", null] },
      },
      required: ["leadId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    armar: (a) => ({
      handler: h(lead.PATCH),
      method: "PATCH",
      path: `/api/v1/leads/{id}`,
      params: { id: String(a.leadId) },
      body: solo(a, ["stageId", "lossReason", "lossNote", "amountCents", "currency", "priority"]),
    }),
  },
  {
    name: "list_bookings",
    title: "Ver agendamentos",
    description: "Agendamentos e bloqueios entre duas datas da empresa, inclusive, no formato AAAA-MM-DD. O intervalo máximo é de 92 dias.",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", format: "date", description: "Data inicial, AAAA-MM-DD" },
        to: { type: "string", format: "date", description: "Data final, AAAA-MM-DD" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => ({ handler: h(bookings.GET), method: "GET", path: "/api/v1/bookings", query: { from: str(a.from), to: str(a.to) } }),
  },
  {
    name: "book_appointment",
    title: "Criar agendamento",
    description:
      "Agende um horário para o contato. Converta a hora local da empresa para UTC e envie startUtc no formato ISO.",
    scope: "operate",
    inputSchema: {
      type: "object",
      properties: {
        contactId: id("ID do contato"),
        startUtc: { type: "string", format: "date-time", description: "Início em UTC, por exemplo 2026-11-10T17:00:00Z" },
        conversationId: { type: "string", description: "Conversa vinculada ao agendamento (opcional)" },
        notes: { type: "string" },
      },
      required: ["contactId", "startUtc"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    armar: (a) => ({
      handler: h(bookings.POST),
      method: "POST",
      path: "/api/v1/bookings",
      body: { kind: "session", ...solo(a, ["contactId", "startUtc", "conversationId", "notes"]) },
    }),
  },
  {
    name: "block_time",
    title: "Bloquear horário",
    description: "Bloqueie um horário da agenda para impedir novos agendamentos pela equipe ou pela IA.",
    scope: "operate",
    inputSchema: {
      type: "object",
      properties: {
        startUtc: { type: "string", format: "date-time", description: "Início em UTC" },
        durationMinutes: { type: "integer", minimum: 5, maximum: 600 },
        notes: { type: "string" },
      },
      required: ["startUtc", "durationMinutes"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    armar: (a) => ({
      handler: h(bookings.POST),
      method: "POST",
      path: "/api/v1/bookings",
      body: { kind: "block", ...solo(a, ["startUtc", "durationMinutes", "notes"]) },
    }),
  },
  {
    name: "list_tasks",
    title: "Consultar minhas tarefas",
    description: "Consulte suas tarefas, prazos e status no CRM.",
    scope: "read",
    inputSchema: { type: "object", properties: {
      scope: { type: "string", enum: ["mine", "shared", "delegated"] },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => ({ handler: h(tasks.GET), method: "GET", path: "/api/v1/tasks",
      query: { scope: str(a.scope), limit: a.limit === undefined ? undefined : String(a.limit) } }),
  },
  {
    name: "create_task",
    title: "Criar tarefa de acompanhamento",
    description: "Crie uma tarefa para você e vincule um contato ou uma negociação. Use requestId ao repetir a mesma solicitação.",
    scope: "operate",
    inputSchema: { type: "object", properties: {
      title: { type: "string", maxLength: 250 },
      description: { type: "string", maxLength: 16000 },
      dueAt: { type: "string", format: "date-time" },
      reminderMinutes: { type: "integer", minimum: 0, maximum: 525600 },
      contactId: id("ID do contato"), leadId: id("ID da negociação"),
      requestId: { type: "string", format: "uuid" },
    }, required: ["title"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    armar: (a) => ({ handler: h(tasks.POST), method: "POST", path: "/api/v1/tasks",
      body: solo(a, ["title", "description", "dueAt", "reminderMinutes", "contactId", "leadId", "requestId"]) }),
  },
  {
    name: "list_prospect_companies",
    title: "Consultar empresas prospectadas",
    description: "Pesquise as empresas já registradas na Prospecção e filtre pela qualificação.",
    scope: "read",
    inputSchema: { type: "object", properties: {
      query: { type: "string", maxLength: 180 },
      status: { type: "string", enum: ["new","qualified","discarded"] },
      page: { type: "integer", minimum: 1, maximum: 10000 },
    }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => ({ handler: h(prospecting.GET), method: "GET", path: "/api/v1/prospecting",
      query: { q: str(a.query), status: str(a.status), page: a.page === undefined ? undefined : String(a.page) } }),
  },
  {
    name: "list_proposals",
    title: "Consultar propostas",
    description: "Veja o status das propostas e filtre pelo ID do cliente.",
    scope: "read",
    inputSchema: { type: "object", properties: {
      contactId: id("ID do contato"), limit: { type: "integer", minimum: 1, maximum: 100 },
    }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    armar: (a) => ({ handler: h(proposals.GET), method: "GET", path: "/api/v1/proposals",
      query: { contactId: str(a.contactId), limit: a.limit === undefined ? undefined : String(a.limit) } }),
  },
  {
    name: "create_proposal_draft",
    title: "Criar rascunho de proposta",
    description: "Crie um rascunho para revisão da equipe. A ação não publica a proposta nem envia mensagens.",
    scope: "operate",
    inputSchema: { type: "object", properties: {
      title: { type: "string", maxLength: 180 }, contactId: id("ID do contato"),
      billingType: { type: "string", enum: ["PIX","BOLETO","CREDIT_CARD"] },
      validUntil: { type: "string", format: "date" }, dueDate: { type: "string", format: "date" },
      description: { type: "string", maxLength: 8000 },
      items: { type: "array", minItems: 1, maxItems: 100, items: { type:"object",
        properties: { name: {type:"string"}, unitCents: {type:"integer"}, quantity: {type:"integer"}, description: {type:"string"} },
        required: ["name","unitCents","quantity"], additionalProperties:false } },
    }, required: ["title","contactId","billingType","validUntil","dueDate","items"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    armar: (a) => ({ handler: h(proposals.POST), method: "POST", path: "/api/v1/proposals",
      body: { ...solo(a, ["title","contactId","billingType","validUntil","dueDate","description","items"]), visibleFields: [] } }),
  },
];

/**
 * Las listas de la API vienen completas; a un modelo le basta con un trozo.
 * `ultimos` se queda con la cola (mensajes: lo reciente está al final).
 */
function recortarLista(
  clave: string,
  max: number,
  filtro?: (item: unknown) => boolean,
  lado: "primeros" | "ultimos" = "primeros"
) {
  return (json: unknown) => {
    const obj = json as Record<string, unknown>;
    const lista = Array.isArray(obj?.[clave]) ? (obj[clave] as unknown[]) : null;
    if (!lista) return json;
    const filtrada = filtro ? lista.filter(filtro) : lista;
    const trozo = lado === "ultimos" ? filtrada.slice(-max) : filtrada.slice(0, max);
    return { ...obj, [clave]: trozo, total: filtrada.length, truncated: trozo.length < filtrada.length };
  };
}

/**
 * «Agent first»: después de `whoami`, primero las de configuración y al
 * final las operativas. El orden es el que ve el modelo en `tools/list`.
 */
export const HERRAMIENTAS: Herramienta[] = [OPERATIVAS[0]!, ...HERRAMIENTAS_CONFIGURACION, ...OPERATIVAS.slice(1)];

export function herramientaPorNombre(nombre: string) {
  return HERRAMIENTAS.find((t) => t.name === nombre);
}

/**
 * Qué herramientas puede usar una llave con estos scopes. Mandar mensajes al
 * cliente (`send`) queda FUERA del MCP a propósito: el MCP es primero para
 * configurar el agente («agent first»); quien quiera
 * mandar por máquina usa la API v1 con una llave que tenga `send`.
 */
export function permitidaPara(t: Herramienta, scopes: readonly string[]) {
  if (t.scope !== "configure") {
    const call = t.armar({});
    if (!integrationAllows(scopes, call.path, call.method)) return false;
    if (t.name === "create_proposal_draft" && !integrationAllows(scopes, "/api/v1/contacts", "GET")) return false;
  } else if (scopes.includes("modules")) return false;
  if (t.scope === "read") return true;
  if (t.scope === "configure") return scopes.includes("configure");
  return scopes.includes("operate");
}
