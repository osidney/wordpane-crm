import { z } from "zod";
import { isVerticalId, verticalCatalog, verticalIds } from "@/lib/verticals";

export const modules = {
  mailbox: "Caixa de e-mail", inbox: "Caixa de entrada", contacts: "Contatos", pipeline: "Funis de vendas", tasks: "Tarefas",
  agro: verticalCatalog.agro.name, projects: verticalCatalog.projects.name, agency: verticalCatalog.agency.name, aesthetics: verticalCatalog.aesthetics.name,
  barber: verticalCatalog.barber.name, petshop: verticalCatalog.petshop.name, clinic: verticalCatalog.clinic.name,
  legal: verticalCatalog.legal.name, food: verticalCatalog.food.name,
  gym: "Academias", calendar: "Agenda", proposals: "Propostas", prospecting: "Prospecção", campaigns: "Campanhas de WhatsApp", emailMarketing: "E-mail marketing",
  marketing:"Inteligência de Marketing", finance: "Financeiro", results: "Resultados", agent: "Agente de IA", lab: "Laboratório", settings: "Configurações",
} as const;
export const moduleKeys = Object.keys(modules) as (keyof typeof modules)[];
export const emailActions = {
  createEmailCampaigns: "Criar campanhas, listas e modelos",
  editEmailCampaigns: "Editar rascunhos, listas e autorizações",
  sendEmailCampaigns: "Enviar testes, agendar e disparar campanhas",
  analyzeEmailCampaigns: "Analisar resultados e histórico de envios",
} as const;
export const permissions = {
  ...emailActions,
  platformSupport: "Atender chamados da Área de Clientes",
  exportContacts: "Exportar contatos", launchCampaigns: "Disparar ou retomar campanhas de WhatsApp",
  cancelBilling: "Cancelar cobranças e assinaturas", managePermissions: "Alterar permissões da equipe",
} as const;
export const permissionKeys = Object.keys(permissions) as (keyof typeof permissions)[];
export type CrmModule = keyof typeof modules;
export type SensitivePermission = keyof typeof permissions;
export const accessSchema = z.object({
  scope: z.enum(["mine", "team", "all"]),
  triage: z.boolean(),
  modules: z.partialRecord(z.enum(moduleKeys), z.enum(["none", "read", "operate"])),
  actions: z.array(z.enum(permissionKeys)).max(permissionKeys.length),
});
export type CrmPolicy = z.infer<typeof accessSchema>;
export type CrmAccess = { memberId: string; policy: CrmPolicy | null; confidential: boolean; connectionLimited?: boolean };
type User = { role: string; access?: CrmAccess };
export type AccessLevel = "none" | "read" | "operate";

export const presets: Record<string, CrmPolicy> = {
  Atendimento: {
    scope: "mine", triage: true, modules: { inbox: "operate", mailbox: "operate", contacts: "operate", tasks: "operate", calendar: "read" }, actions: [],
  },
  Comercial: {
    scope: "team", triage: true,
    modules: { inbox: "operate", mailbox: "operate", contacts: "operate", pipeline: "operate", tasks: "operate", calendar: "operate" }, actions: [],
  },
  Financeiro: {
    scope: "all", triage: true, modules: { finance: "operate" }, actions: [],
  },
  Gestor: {
    scope: "all", triage: true,
    modules: Object.fromEntries(moduleKeys.map(key => [key, key === "settings" ? "none" : "operate"])),
    actions: ["exportContacts", "launchCampaigns", "cancelBilling", "createEmailCampaigns", "editEmailCampaigns", "sendEmailCampaigns", "analyzeEmailCampaigns"],
  },
};

export function hasConversationPolicy(user: User) {
  return user.role !== "owner" && !!(user.access && (user.access.confidential || (user.access.policy && (user.access.policy.scope !== "all" || !user.access.policy.triage))));
}

export function needsConversationFilter(user: User) {
  return hasConversationPolicy(user) || (user.role !== "owner" && user.access?.connectionLimited === true);
}

export function moduleLevel(user: User, module: CrmModule): AccessLevel {
  if (user.role === "owner") return "operate";
  if(module==="marketing") return "none";
  if (needsConversationFilter(user) && ((isVerticalId(module) && module !== "legal") || ["gym", "prospecting", "proposals", "campaigns", "emailMarketing", "results", "agent", "lab"].includes(module))) return "none";
  if (user.access?.policy) return user.access.policy.modules[module] ?? "none";
  if (["settings", "finance", "campaigns", "emailMarketing"].includes(module) && user.role !== "admin") return "none";
  return "operate";
}

export function canUseModule(user: User, module: CrmModule, write = false) {
  const level = moduleLevel(user, module);
  return write ? level === "operate" : level !== "none";
}

export function hasPermission(user: User, permission: SensitivePermission) {
  if (user.role === "owner") return true;
  if (user.access?.policy) return user.access.policy.actions.includes(permission);
  return permission !== "managePermissions" && permission !== "platformSupport" && user.role === "admin";
}

export function pageModule(path: string): CrmModule | undefined {
  const vertical = verticalIds.find(id => path === verticalCatalog[id].path || path.startsWith(verticalCatalog[id].path + "/"));
  if (vertical) return vertical;
  if (path.endsWith("/cobrancas") || path.endsWith("/faturamento")) return "finance";
  return ({
    emails: "mailbox", inbox: "inbox", "follow-up": "inbox", "automacoes-instagram": "inbox", contacts: "contacts", contatos: "contacts", pipeline: "pipeline", tarefas: "tasks", agenda: "calendar", bookings: "calendar",
    academias: "gym", propostas: "proposals", prospeccao: "prospecting", formularios: "settings", campanhas: "campaigns", "email-marketing": "emailMarketing", recorrencias: "finance", "banco-inter": "finance",
    cursos:"settings", inteligencia:"agent", "redes-sociais":"marketing", marketing:"marketing", results: "results", agent: "agent", lab: "lab", settings: "settings", onboarding: "settings",
  } as Record<string, CrmModule>)[path.split("/")[1] ?? ""];
}
