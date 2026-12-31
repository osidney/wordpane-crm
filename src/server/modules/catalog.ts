import { WORDPANE_CLIENT_AREA } from "@/lib/clientfence-label";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { verticalCatalog } from "@/lib/verticals";
import { getSql } from "@/lib/db";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import { uazEnabled } from "@/server/uazapi/settings";

export const catalog = {
  ...verticalCatalog,
  marketing: { name: "Inteligência de Marketing", description: "Crie e agende publicações em Redes sociais. Compare anúncios, tráfego, leads e vendas com IA." },
  commerce: { name: "Serviços e contratos", description: "Publique planos no portal, recolha aceites e acompanhe vigência, implantação e renovação." },
  inter: { name: "Banco Inter Empresas", description: "Emita boleto com Pix, compartilhe a fatura e prepare a NFS-e nacional após o pagamento." },
  fiscal: { name: "Notas fiscais de serviço", description: "Emita e acompanhe NFS-e pelo Emissor Nacional com certificado A1, pelo Asaas ou pelo Notaas." },
  sla: { name: "SLA e Tempo de Resposta", description: "Defina prazos, acompanhe conversas aguardando e meça a agilidade no atendimento." },
  followup: {name:"Follow-up", description:"Organize retornos de atendimento e cadências por etapa do funil."},
  shop_orders: { name: "Lojas integradas", description: "Consulte pedidos, pagamentos e rastreio na conversa com o cliente." },
  feedback: { name: "Avaliações de atendimento", description: "Peça uma nota ao concluir a conversa e acompanhe a satisfação dos clientes." },
  mailbox: { name: "Caixa de e-mail", description: "Receba, responda e acompanhe e-mails do atendimento e comercial." },
  email_marketing: {
    name: "E-mail marketing",
    description: "Crie campanhas para públicos do CRM, automatize envios e acompanhe os resultados.",
  },
  proposals: { name: "Propostas", description: "Monte propostas comerciais, compartilhe pelo WhatsApp e acompanhe o aceite e a cobrança." },
  tasks: {name:"Tarefas",description:"Organize compromissos, delegue tarefas e acompanhe o trabalho da equipe."},
  prospecting: {name:"Prospecção",description:"Encontre empresas, qualifique oportunidades e organize a abordagem comercial."},
  campaigns:{name:"Campanhas de WhatsApp",description:"Públicos, mensagens e envios agendados pelas conexões da equipe."},
  calendar: {
    name: "Agenda",
    description: "Horários de atendimento, reuniões, conectores e lembretes.",
  },
  gym: { name: "Academias", description: "Matrículas, planos, turmas, frequência e renovações." },
  academy: {name:"Cursos e treinamentos",description:"Publique aulas no portal e libere cursos por aluno ou serviço contratado."},
  customer_portal: { name: "Portal do cliente", description: "Acesso dos clientes a solicitações, faturas, propostas e serviços." },
  clientfence: {
    name: WORDPANE_CLIENT_AREA,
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
  instagram_automations: { name: "Redes sociais · Automações do Instagram", description: "Transforme comentários e respostas no Direct em oportunidades no funil." },
  zernio: { name: "Zernio", description: "Conecte Instagram, Messenger, TikTok e outras redes à caixa de entrada." },
  uazapi: {
    name: "Conexões Uazapi",
    description: "Números de WhatsApp, pareamento e conexão de cada conta.",
  },
} as const;
export type ModuleId = keyof typeof catalog;

export function canManageModules(session: SessionContext) {
  return canConfigure(session.role) && canUseModule(session, "settings", true) && !needsConversationFilter(session);
}

export function availableModules() {
  const flags: Record<ModuleId, boolean> = {
    sla: true,
    feedback:true,
    followup:true,
    shop_orders:true,
    mailbox:true,
    email_marketing: true,
    marketing:true, commerce:true, inter:true, fiscal:true, proposals:true,
    tasks:true,
    prospecting:true,
    campaigns:true,
    calendar: agendaEnabled(),
    asaas: asaasEnabled(),
    uazapi: uazEnabled(),
    zernio: true,
    instagram_automations: true,
    forms: true,
    clientfence: true,
    academy:true, customer_portal: true,
    gym: true,
    agro: true, projects: true, agency: true, aesthetics: true, barber: true, petshop: true, clinic: true, legal: true, food: true,
  };
  return (Object.keys(catalog) as ModuleId[]).filter((id) => flags[id]);
}

export async function modulesFor(org: string) {
  const sql = getSql();
  const [row] = await sql`select
 array(select module from settings_module where organization_id=${org}) installed,
 exists(
   select 1 from email_marketing_settings e
   where e.organization_id=${org} and e.enabled and e.from_email <> ''
     and (e.transport is not null or exists(
       select 1 from smtp_settings s
       where s.organization_id=e.organization_id and s.enabled and s.from_email=e.from_email
     ))
 ) email_sending,
 exists(select 1 from calendar_settings where organization_id=${org}) calendar,
 exists(select 1 from google_credentials where organization_id=${org}) google,
 exists(select 1 from zoom_credentials where organization_id=${org}) zoom,
 exists(select 1 from booking where organization_id=${org}) booked,
 exists(select 1 from clientfence_connection where organization_id=${org}) portal,
 exists(select 1 from clientfence_connection where organization_id=${org} and enabled) portal_on,
 (select count(*)::int from form_hook where organization_id=${org} and draft is null) hooks,
 (select count(*)::int from form_hook where organization_id=${org} and draft is not null) native_forms,
 (select environment from inter_connection where organization_id=${org} and active limit 1) inter_env,
 (select environment from asaas_connection where organization_id=${org} and active limit 1) billing,
 (select count(*)::int from uazapi_credentials where organization_id=${org} and active) accounts,
 (select count(*)::int from uazapi_credentials where organization_id=${org} and active and connected) connected`;
  if(!row) throw new Error("Não foi possível consultar os módulos.");
  const used: Record<ModuleId, boolean> = {
    sla: false,
    feedback:false,
    followup:false,
    shop_orders:false,
    mailbox:false,
    email_marketing: false,
    marketing:false, commerce:false, inter:false, fiscal:false, proposals:false,
    tasks:false,
    prospecting:false,
    campaigns:false,
    calendar: row.calendar || row.google || row.zoom || row.booked,
    clientfence: row.portal,
    academy:false, customer_portal: false,
    gym: false,
    agro: false, projects: false, agency: false, aesthetics: false, barber: false, petshop: false, clinic: false, legal: false, food: false,
    forms: row.hooks > 0 || row.native_forms > 0,
    asaas: !!row.billing,
    uazapi: row.accounts > 0,
    zernio: false,
    instagram_automations: false,
  };
  const detail: Record<ModuleId, string> = {
    sla: "Metas, alertas e desempenho da equipe",
    followup:"Conversas e cadências do funil",
    shop_orders:"Pedidos no atendimento",
    feedback:"Pesquisas, notas e acompanhamento",
    mailbox:"Contas individuais e compartilhadas",
    email_marketing: row.installed.includes("email_marketing") && row.email_sending
      ? "Envio por SMTP habilitado"
      : "Envio por SMTP desabilitado",
    marketing:"Mídia paga e tráfego orgânico · Proprietário", commerce:"Planos, contratos e renovação", fiscal:"Emissor Nacional · Asaas · Notaas",
    proposals:"Catálogo, propostas e cobranças por aceite",
    tasks:"Planejamento e colaboração da equipe",
    prospecting:"Apify e abordagem comercial",
    campaigns:"Envios e públicos",
    calendar: used.calendar
      ? "Agenda em uso"
      : "Configure os horários da equipe",
    gym: "Unidades, turmas e atendimento de alunos",
    agro: "Propriedades rurais, catálogo e cotações", projects: "Projetos, etapas e tarefas", agency: "Projetos e entregas", aesthetics: "Procedimentos e sessões",
    barber: "Agenda e planos de cortes", petshop: "Reservas e atendimento de pets",
    clinic: "Agenda e recepção de pacientes", legal: "Atendimentos, casos e portal jurídico", food: "Loja pública, pagamentos e cozinha",
    academy:"Aulas, matrículas e certificados no portal", customer_portal: "Atendimento, convites e acesso externo",
    clientfence: row.portal_on
      ? "Integração habilitada"
      : row.portal
        ? "Integração desabilitada"
        : "Conecte a área de clientes",
    forms:
      row.native_forms > 0 ? row.native_forms + " formulário(s) · " + row.hooks + " webhook(s)" : row.hooks === 1
        ? "1 webhook cadastrado"
        : row.hooks + " webhooks cadastrados",
    inter: row.inter_env === "production" ? "Conta em produção" : row.inter_env === "sandbox" ? "Conta de teste" : "Boleto com Pix e baixa automática",
    asaas:
      row.billing === "production"
        ? "Conta em produção"
        : row.billing === "sandbox"
          ? "Conta de teste"
          : "Conecte sua conta Asaas",
    instagram_automations: "Comentários, Direct e etapas do funil",
    zernio: "Redes sociais e mensagens diretas",
    uazapi: row.connected + " de " + row.accounts + " números conectados",
  };
  const byName = new Intl.Collator("pt-BR", { sensitivity: "base" });
  return availableModules()
    .map((id) => ({
      id,
      ...catalog[id],
      active: used[id] || row.installed.includes(id),
      detail: detail[id],
    }))
    .sort((a, b) => byName.compare(a.name, b.name));
}
