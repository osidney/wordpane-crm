import { getSql } from "@/lib/db";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import { uazEnabled } from "@/server/uazapi/settings";

export const catalog = {
  mailbox: { name: "Caixa de e-mail", description: "Receba, responda e acompanhe e-mails do atendimento e comercial." },
  proposals: { name: "Propostas", description: "Monte propostas comerciais, compartilhe pelo WhatsApp e acompanhe o aceite e a cobrança." },
  tasks: {name:"Tarefas",description:"Organize compromissos, delegue tarefas e acompanhe o trabalho da equipe."},
  prospecting: {name:"Prospecção",description:"Encontre empresas, qualifique oportunidades e organize a abordagem comercial."},
  campaigns:{name:"Campanhas de WhatsApp",description:"Públicos, mensagens e envios agendados pelas conexões da equipe."},
  calendar: {
    name: "Agenda",
    description: "Horários de atendimento, reuniões, conectores e lembretes.",
  },
  clientfence: {
    name: "Área de clientes",
    description:
      "Vínculo com clientes, serviços, faturas e tickets de atendimento.",
  },
  forms: {
    name: "Formulários e webhooks",
    description:
      "Receba oportunidades de sites e formulários diretamente nos funis.",
  },
  asaas: {
    name: "Cobranças (Asaas)",
    description: "Conta de cobrança, notificações e lembretes de pagamento.",
  },
  uazapi: {
    name: "Conexões Uazapi",
    description: "Números de WhatsApp, pareamento e conexão de cada conta.",
  },
} as const;
export type ModuleId = keyof typeof catalog;
export function availableModules() {
  const flags: Record<ModuleId, boolean> = {
    mailbox:true,
    proposals:true,
    tasks:true,
    prospecting:true,
    campaigns:true,
    calendar: agendaEnabled(),
    asaas: asaasEnabled(),
    uazapi: uazEnabled(),
    forms: true,
    clientfence: true,
  };
  return (Object.keys(catalog) as ModuleId[]).filter((id) => flags[id]);
}

export async function modulesFor(org: string) {
  const sql = getSql();
  const [row] = await sql`select
 array(select module from settings_module where organization_id=${org}) installed,
 exists(select 1 from calendar_settings where organization_id=${org}) calendar,
 exists(select 1 from google_credentials where organization_id=${org}) google,
 exists(select 1 from zoom_credentials where organization_id=${org}) zoom,
 exists(select 1 from booking where organization_id=${org}) booked,
 exists(select 1 from clientfence_connection where organization_id=${org}) portal,
 exists(select 1 from clientfence_connection where organization_id=${org} and enabled) portal_on,
 (select count(*)::int from form_hook where organization_id=${org}) hooks,
 (select environment from asaas_connection where organization_id=${org} and active limit 1) billing,
 (select count(*)::int from uazapi_credentials where organization_id=${org} and active) accounts,
 (select count(*)::int from uazapi_credentials where organization_id=${org} and active and connected) connected`;
  if(!row) throw new Error("Não foi possível consultar os módulos.");
  const used: Record<ModuleId, boolean> = {
    mailbox:false,
    proposals:false,
    tasks:false,
    prospecting:false,
    campaigns:false,
    calendar: row.calendar || row.google || row.zoom || row.booked,
    clientfence: row.portal,
    forms: row.hooks > 0,
    asaas: !!row.billing,
    uazapi: row.accounts > 0,
  };
  const detail: Record<ModuleId, string> = {
    mailbox:"Contas individuais e compartilhadas",
    proposals:"Catálogo, propostas e cobranças por aceite",
    tasks:"Planejamento e colaboração da equipe",
    prospecting:"Apify e abordagem comercial",
    campaigns:"Envios e públicos",
    calendar: used.calendar
      ? "Agenda em uso"
      : "Configure os horários da equipe",
    clientfence: row.portal_on
      ? "Integração habilitada"
      : row.portal
        ? "Integração desabilitada"
        : "Conecte a área de clientes",
    forms:
      row.hooks === 1
        ? "1 webhook cadastrado"
        : row.hooks + " webhooks cadastrados",
    asaas:
      row.billing === "production"
        ? "Conta em produção"
        : row.billing === "sandbox"
          ? "Conta de teste"
          : "Conecte sua conta Asaas",
    uazapi: row.connected + " de " + row.accounts + " números conectados",
  };
  return availableModules().map((id) => ({
    id,
    ...catalog[id],
    active: used[id] || row.installed.includes(id),
    detail: detail[id],
  }));
}
