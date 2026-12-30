/**
 * 069 — Herramientas MCP de CONFIGURACIÓN.
 *
 * Son el corazón de «WordPane CRM agent first»: el dueño le pide a Claude «quiero
 * que mi agente agende así» y Claude lo configura con estas herramientas.
 * Igual que las operativas, cada una es una llamada a una ruta de la API v1
 * con la misma credencial: permisos, aislamiento y límites salen de ahí, no
 * de aquí.
 *
 * Todas exigen el permiso `configure` (Ajustes → API → «Configurar el
 * agente»), que a su vez exige que quien la creó sea dueño o administrador.
 *
 * Diferencias con la edición en la nube: la raíz no guarda versiones de la
 * configuración ni recordatorios de citas, y el cerebro (Nea u otro) se
 * conecta en el despliegue (`BRAIN_DISPATCH_URL`), así que aquí solo se lee.
 */
import * as profile from "@/app/api/v1/agent/profile/route";
import * as preset from "@/app/api/v1/agent/preset/route";
import * as readiness from "@/app/api/v1/agent/readiness/route";
import * as simulate from "@/app/api/v1/agent/simulate/route";
import * as knowledge from "@/app/api/v1/knowledge/route";
import * as knowledgeEntry from "@/app/api/v1/knowledge/[id]/route";
import * as knowledgeSize from "@/app/api/v1/knowledge/size/route";
import * as calendarSettings from "@/app/api/v1/calendar/settings/route";
import * as availability from "@/app/api/v1/calendar/availability/route";
import * as stages from "@/app/api/v1/pipeline/stages/route";
import * as stage from "@/app/api/v1/pipeline/stages/[id]/route";
import * as quickReplies from "@/app/api/v1/quick-replies/route";
import * as quickReply from "@/app/api/v1/quick-replies/[id]/route";
import * as brain from "@/app/api/v1/brain/route";
import * as ai from "@/app/api/v1/ai/route";
import { CLAVES_HERRAMIENTA, ROLES } from "@/lib/agent-roles";
import type { Herramienta, Llamada } from "./herramientas";

type Args = Record<string, unknown>;
const h = (fn: unknown) => fn as Llamada["handler"];
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
function solo(args: Args, claves: string[]) {
  const out: Args = {};
  for (const k of claves) if (k in args && args[k] !== undefined) out[k] = args[k];
  return out;
}
const idDe = (que: string) => ({ type: "string", description: `ID de ${que}` });
const lectura = { readOnlyHint: true, openWorldHint: false } as const;
const cambio = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const alta = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;
const borra = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;
const sinArgs = { type: "object" as const, properties: {}, additionalProperties: false };

/** De `readiness` el modelo necesita qué falta y cómo se resuelve. */
function resumenListo(json: unknown) {
  const r = json as {
    enabled?: boolean;
    steps?: { key: string; label: string; status: string }[];
    pendientes?: { key: string }[];
  };
  const pendientes = r.pendientes ?? [];
  return {
    agenteEncendido: r.enabled ?? false,
    // «Tu agente» (el cerebro) es opcional: sin él WordPane CRM es una bandeja manual.
    listoParaContestar: pendientes.length === 0,
    pendientes,
    pasos: (r.steps ?? []).map((s) => ({ key: s.key, label: s.label, status: s.status })),
  };
}

export const HERRAMIENTAS_CONFIGURACION: Herramienta[] = [
  {
    name: "get_setup_status",
    title: "O que falta configurar no agente?",
    description:
      "Confira se o agente está pronto para atender. Cada pendência inclui instruções e o link para a configuração correspondente.",
    scope: "configure",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(readiness.GET), method: "GET", path: "/api/v1/agent/readiness", recortar: resumenListo }),
  },
  {
    name: "get_agent_config",
    title: "Ver configuração do agente",
    description:
      "Consulte nome, tom de voz, instruções, regras de encaminhamento, saudação, função, ferramentas e prazo para retomar conversas.",
    scope: "configure",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(profile.GET), method: "GET", path: "/api/v1/agent/profile" }),
  },
  {
    name: "update_agent_config",
    title: "Alterar configuração do agente",
    description:
      "Envie apenas os campos a alterar. Cadastre serviços, preços, horários e perguntas frequentes na base de conhecimento.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", maxLength: 60, description: "Nome usado pelo agente ao se apresentar" },
        tone: { type: ["string", "null"], maxLength: 500, description: "Estilo de escrita, formalidade, tamanho das mensagens e uso de emojis" },
        instructions: {
          type: ["string", "null"],
          maxLength: 8000,
          description: "Público atendido, objetivo, etapas da conversa e limites de atuação",
        },
        escalationRules: { type: ["string", "null"], maxLength: 4000, description: "Quando encaminhar a conversa para a equipe" },
        greeting: { type: ["string", "null"], maxLength: 1000, description: "Saudação da primeira mensagem" },
        tools: {
          type: "array",
          items: { type: "string", enum: [...CLAVES_HERRAMIENTA] },
          description:
            "Ferramentas do agente para registrar dados na ficha, mover ofertas, agendar, reagendar e encerrar o atendimento. O encaminhamento para a equipe continua disponível.",
        },
        enabled: { type: "boolean", description: "Ativar (true) ou desativar (false) o agente" },
        reactivateAfterHours: {
          type: ["integer", "null"],
          minimum: 1,
          maximum: 720,
          description:
            "Prazo em horas para a IA retomar uma conversa pausada por atendimento humano. Use null para mantê-la pausada.",
        },
      },
      additionalProperties: false,
    },
    annotations: cambio,
    armar: (a) => ({
      handler: h(profile.PUT),
      method: "PUT",
      path: "/api/v1/agent/profile",
      body: solo(a, ["name", "tone", "instructions", "escalationRules", "greeting", "tools", "enabled", "reactivateAfterHours"]),
    }),
  },
  {
    name: "load_role",
    title: "Carregar função do agente",
    description: `Substitui o tom de voz, a saudação, as instruções, as regras de encaminhamento e as ferramentas pelas da função selecionada. Confirme com o responsável antes de aplicar. ${Object.values(
      ROLES
    )
      .map((r) => `${r.clave} (${r.descripcion})`)
      .join("; ")}.`,
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: { role: { type: "string", enum: Object.keys(ROLES) } },
      required: ["role"],
      additionalProperties: false,
    },
    annotations: { ...cambio, destructiveHint: true },
    armar: (a) => ({ handler: h(preset.POST), method: "POST", path: "/api/v1/agent/preset", body: { role: a.role } }),
  },
  {
    name: "simulate_conversation",
    title: "Testar o agente sem WhatsApp",
    description:
      "Simula mensagens de um cliente usando o agente e a configuração atuais. A simulação consome créditos do provedor de IA.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        turns: {
          type: "array",
          minItems: 1,
          maxItems: 3,
          items: { type: "string", maxLength: 2000 },
          description: 'Mensagens do cliente em ordem, uma por interação. Ex.: [\"Olá, tem horário amanhã?\", \"Pode ser às 10h\"]',
        },
        history: {
          type: "array",
          maxItems: 40,
          items: {
            type: "object",
            properties: { role: { type: "string", enum: ["customer", "agent"] }, text: { type: "string", maxLength: 2000 } },
            required: ["role", "text"],
            additionalProperties: false,
          },
          description: "Histórico anterior, se houver (customer = cliente, agent = agente).",
        },
        contactName: { type: "string", maxLength: 80, description: "Nome do cliente de teste (opcional)." },
      },
      required: ["turns"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    armar: (a) => ({
      handler: h(simulate.POST),
      method: "POST",
      path: "/api/v1/agent/simulate",
      body: solo(a, ["turns", "history", "contactName"]),
    }),
  },
  {
    name: "list_knowledge",
    title: "Consultar base de conhecimento",
    description:
      "Perguntas e respostas (kind qa) e blocos de texto (kind block) que o agente pode usar como fonte sobre a empresa.",
    scope: "configure",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(knowledge.GET), method: "GET", path: "/api/v1/knowledge" }),
  },
  {
    name: "get_knowledge_size",
    title: "Tamanho da base de conhecimento",
    description: "Consulte o total de caracteres e o limite recomendado antes de adicionar conteúdo. A base é enviada no contexto do agente.",
    scope: "configure",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(knowledgeSize.GET), method: "GET", path: "/api/v1/knowledge/size" }),
  },
  {
    name: "add_knowledge",
    title: "Adicionar à base de conhecimento",
    description:
      "Adicione uma pergunta e sua resposta (kind qa) ou um bloco de texto (kind block) sobre serviços, preços, horários ou políticas. Use dados confirmados pela empresa.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["qa", "block"] },
        question: { type: "string", maxLength: 500, description: "Apenas com kind qa" },
        answer: { type: "string", maxLength: 4000, description: "Apenas com kind qa" },
        content: { type: "string", maxLength: 8000, description: "Apenas com kind block" },
      },
      required: ["kind"],
      additionalProperties: false,
    },
    annotations: alta,
    armar: (a) => ({
      handler: h(knowledge.POST),
      method: "POST",
      path: "/api/v1/knowledge",
      body: a.kind === "qa" ? solo(a, ["kind", "question", "answer"]) : solo(a, ["kind", "content"]),
    }),
  },
  {
    name: "update_knowledge",
    title: "Editar base de conhecimento",
    description: "Edite question e answer para uma entrada qa ou content para uma entrada block.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        entryId: idDe("a entrada (list_knowledge)"),
        question: { type: "string", maxLength: 500 },
        answer: { type: "string", maxLength: 4000 },
        content: { type: "string", maxLength: 8000 },
      },
      required: ["entryId"],
      additionalProperties: false,
    },
    annotations: cambio,
    armar: (a) => ({
      handler: h(knowledgeEntry.PATCH),
      method: "PATCH",
      path: "/api/v1/knowledge/{id}",
      params: { id: String(a.entryId) },
      body: solo(a, ["question", "answer", "content"]),
    }),
  },
  {
    name: "delete_knowledge",
    title: "Excluir da base de conhecimento",
    description: "Exclua uma entrada da base. A exclusão é permanente. Confirme com o responsável antes de continuar.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: { entryId: idDe("a entrada (list_knowledge)") },
      required: ["entryId"],
      additionalProperties: false,
    },
    annotations: borra,
    armar: (a) => ({
      handler: h(knowledgeEntry.DELETE),
      method: "DELETE",
      path: "/api/v1/knowledge/{id}",
      params: { id: String(a.entryId) },
    }),
  },
  {
    name: "get_calendar_settings",
    title: "Ver agenda",
    description:
      "Consulte horários semanais, duração dos agendamentos, intervalos, antecedência, fuso horário e forma de acesso à reunião.",
    scope: "configure",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(calendarSettings.GET), method: "GET", path: "/api/v1/calendar/settings" }),
  },
  {
    name: "update_calendar_settings",
    title: "Alterar agenda",
    description:
      "Envie os campos que deseja alterar. Confira os horários resultantes com check_availability.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        weeklyHours: {
          type: "object",
          description:
            'Para cada dia (mon, tue, wed, thu, fri, sat, sun), informe os intervalos { start, end } na hora local, no formato HH:MM. Uma lista vazia indica dia fechado.',
        },
        slotMinutes: { type: "number", description: "Duração de cada agendamento em minutos" },
        bufferMinutes: { type: "number", description: "Intervalo entre agendamentos em minutos" },
        minNoticeHours: { type: "number", description: "Antecedência mínima em horas" },
        maxDaysAhead: { type: "number", description: "Máximo de dias de antecedência para agendar" },
        timezone: { type: "string", description: "Fuso horário IANA, por exemplo America/Sao_Paulo" },
        connector: { type: "string", description: "Forma de acesso à reunião, por exemplo enlace-fijo. Consulte get_calendar_settings." },
        googleVisibility: { type: "string", enum: ["busy", "public", "hidden"], description: "Visibilidade de eventos do Google. Somente horários (busy), incluir títulos públicos (public) ou ocultar eventos (hidden). Não afeta o cálculo de disponibilidade." },
        meetingLink: { type: ["string", "null"], description: "Link fixo da reunião (conector enlace-fijo)" },
      },
      additionalProperties: false,
    },
    annotations: cambio,
    armar: (a) => ({
      handler: h(calendarSettings.PUT),
      method: "PUT",
      path: "/api/v1/calendar/settings",
      body: solo(a, ["weeklyHours", "slotMinutes", "bufferMinutes", "minNoticeHours", "maxDaysAhead", "timezone", "connector", "meetingLink", "googleVisibility"]),
    }),
  },
  {
    name: "check_availability",
    title: "Consultar horários disponíveis",
    description:
      "Confira os horários que o agente pode oferecer. Informe as datas no formato AAAA-MM-DD.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        to: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      },
      additionalProperties: false,
    },
    annotations: lectura,
    armar: (a) => ({
      handler: h(availability.GET),
      method: "GET",
      path: "/api/v1/calendar/availability",
      query: { from: str(a.from), to: str(a.to) },
    }),
  },
  {
    name: "create_pipeline_stage",
    title: "Criar etapa do funil de vendas",
    description: "Adicione uma etapa ao funil de vendas. Consulte list_pipeline_stages e use update_pipeline_stage com position para alterar a ordem.",
    scope: "configure",
    inputSchema: { type: "object", properties: { name: { type: "string", maxLength: 60 } }, required: ["name"], additionalProperties: false },
    annotations: alta,
    armar: (a) => ({ handler: h(stages.POST), method: "POST", path: "/api/v1/pipeline/stages", body: { name: a.name } }),
  },
  {
    name: "update_pipeline_stage",
    title: "Renomear ou reordenar etapa",
    description: "Altere o nome ou a posição da etapa. A primeira posição é 0.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        stageId: idDe("etapa (list_pipeline_stages)"),
        name: { type: "string", maxLength: 60 },
        position: { type: "integer", minimum: 0 },
      },
      required: ["stageId"],
      additionalProperties: false,
    },
    annotations: cambio,
    armar: (a) => ({
      handler: h(stage.PATCH),
      method: "PATCH",
      path: "/api/v1/pipeline/stages/{id}",
      params: { id: String(a.stageId) },
      body: solo(a, ["name", "position"]),
    }),
  },
  {
    name: "delete_pipeline_stage",
    title: "Excluir etapa",
    description:
      "Exclua uma etapa. Se houver ofertas, informe moveToStageId para transferi-las. Confirme antes de excluir.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        stageId: idDe("a etapa a excluir"),
        moveToStageId: idDe("etapa que receberá as ofertas"),
      },
      required: ["stageId"],
      additionalProperties: false,
    },
    annotations: borra,
    armar: (a) => ({
      handler: h(stage.DELETE),
      method: "DELETE",
      path: "/api/v1/pipeline/stages/{id}",
      params: { id: String(a.stageId) },
      query: { moveTo: str(a.moveToStageId) },
    }),
  },
  {
    name: "list_quick_replies",
    title: "Ver respostas rápidas",
    description: "Textos que a equipe insere na conversa digitando /atalho.",
    scope: "configure",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(quickReplies.GET), method: "GET", path: "/api/v1/quick-replies" }),
  },
  {
    name: "create_quick_reply",
    title: "Criar resposta rápida",
    description: "Informe o texto e um atalho de 1 a 32 caracteres. Use letras, números, hífen ou sublinhado.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: { atajo: { type: "string", maxLength: 32 }, texto: { type: "string", maxLength: 4000 } },
      required: ["atajo", "texto"],
      additionalProperties: false,
    },
    annotations: alta,
    armar: (a) => ({ handler: h(quickReplies.POST), method: "POST", path: "/api/v1/quick-replies", body: solo(a, ["atajo", "texto"]) }),
  },
  {
    name: "update_quick_reply",
    title: "Editar resposta rápida",
    description: "Envie o atalho e o texto, mesmo que apenas um deles tenha mudado.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        quickReplyId: idDe("a resposta rápida (list_quick_replies)"),
        atajo: { type: "string", maxLength: 32 },
        texto: { type: "string", maxLength: 4000 },
      },
      required: ["quickReplyId", "atajo", "texto"],
      additionalProperties: false,
    },
    annotations: cambio,
    armar: (a) => ({
      handler: h(quickReply.PATCH),
      method: "PATCH",
      path: "/api/v1/quick-replies/{id}",
      params: { id: String(a.quickReplyId) },
      body: solo(a, ["atajo", "texto"]),
    }),
  },
  {
    name: "delete_quick_reply",
    title: "Excluir resposta rápida",
    description: "Exclua uma resposta rápida.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: { quickReplyId: idDe("a resposta rápida") },
      required: ["quickReplyId"],
      additionalProperties: false,
    },
    annotations: borra,
    armar: (a) => ({
      handler: h(quickReply.DELETE),
      method: "DELETE",
      path: "/api/v1/quick-replies/{id}",
      params: { id: String(a.quickReplyId) },
    }),
  },
  {
    name: "get_brain",
    title: "Quem está respondendo?",
    description:
      "Consulte o agente conectado, a disponibilidade e o motivo de uma eventual interrupção no atendimento.",
    scope: "configure",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(brain.GET), method: "GET", path: "/api/v1/brain" }),
  },
  {
    name: "get_ai_status",
    title: "Status do provedor de IA",
    description:
      "Consulte o provedor, o modelo, os últimos quatro caracteres da chave salva e o resultado da conexão.",
    scope: "configure",
    inputSchema: sinArgs,
    annotations: lectura,
    armar: () => ({ handler: h(ai.GET), method: "GET", path: "/api/v1/ai" }),
  },
  {
    name: "save_ai_key",
    title: "Salvar chave do provedor de IA",
    description:
      "Salve a chave criptografada e o modelo da empresa. Para o OpenRouter, o responsável pode gerar a chave em https://openrouter.ai/settings/keys e inseri-la em Configurações → IA.",
    scope: "configure",
    inputSchema: {
      type: "object",
      properties: {
        provider: { type: "string", enum: ["openrouter", "openai_compatible"], description: "Use openrouter, salvo se a empresa utilizar outro provedor" },
        model: { type: "string", maxLength: 200, description: "Por exemplo, anthropic/claude-sonnet-4.5 (ver get_ai_status)" },
        token: { type: "string", maxLength: 4096, description: "A chave (sk-or-…)" },
        baseUrl: { type: "string", description: "Apenas com openai_compatible" },
      },
      required: ["provider", "model"],
      additionalProperties: false,
    },
    annotations: cambio,
    armar: (a) => ({ handler: h(ai.PUT), method: "PUT", path: "/api/v1/ai", body: solo(a, ["provider", "model", "token", "baseUrl"]) }),
  },
];
