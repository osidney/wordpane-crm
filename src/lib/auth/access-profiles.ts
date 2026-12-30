import { z } from "zod";
import {
  emailActions, moduleKeys, moduleLevel, modules, permissionKeys, presets,
  type CrmModule, type CrmPolicy, type SensitivePermission,
} from "./crm-access";

export type AccessProfile = {
  id: string; name: string; description: string; version: number;
  builtin: boolean; policy: CrmPolicy;
};
export type ProfileMember = {
  id: string; name: string; email: string; role: string;
  profileId: string | null; policy: CrmPolicy | null; groups: string[];
  connections: string[]; departments: string[]; current: boolean; invitationPending: boolean; revision: number;
};
export type ProfileHistory = {
  id: string; actor: string; description: string; createdAt: string;
};
export type ProfileDirectory = {
  profiles: AccessProfile[]; members: ProfileMember[]; groups: { id: string; name: string }[];
  departments: { id: string; name: string }[]; departmentRevision: number;
  connections: { key: string; name: string; channel: string; restricted: boolean }[];
  pending: { id: string; name: string; profileId: string }[];
  confidential: boolean; support: boolean; history: ProfileHistory[];
};

const model = (id: string, name: string, description: string, policy: CrmPolicy): AccessProfile =>
  ({ id, name, description, policy, version: 1, builtin: true });

// O administrador usa o papel nativo. Os demais perfis são políticas de membro.
// A lista explícita evita que o Gestor ganhe operações sensíveis de módulos futuros.
export const builtinProfiles: AccessProfile[] = [
  model("admin", "Administrador", "Configura o CRM e gerencia a operação. A propriedade da conta permanece com o titular.", {
    scope: "all", triage: true,
    modules: Object.fromEntries(moduleKeys.filter(k => k !== "marketing").map(k => [k, "operate"])),
    actions: permissionKeys.filter(k => k !== "managePermissions" && k !== "platformSupport"),
  }),
  model("manager", "Gestor", "Coordena a equipe, acompanha negócios e consulta os resultados da empresa.", {
    scope: "all", triage: true, actions: [],
    modules: { inbox: "operate", mailbox: "operate", contacts: "operate", tasks: "operate",
      calendar: "operate", pipeline: "operate", proposals: "operate", prospecting: "operate",
      finance: "read", campaigns: "read", projects: "operate", results: "read" },
  }),
  model("support", "Suporte", "Atende as conversas da equipe e acompanha os clientes no funil.", {
    ...presets.Atendimento!, scope: "team", modules: { ...presets.Atendimento!.modules, pipeline: "read" },
  }),
  model("service", "Atendimento", "Responde às próprias conversas e assume atendimentos da fila.", presets.Atendimento!),
  model("sales", "Comercial", "Atende os contatos da equipe e movimenta negociações no funil.", presets.Comercial!),
  model("finance", "Financeiro", "Opera o Financeiro sem cancelar cobranças ou assinaturas.", presets.Financeiro!),
];

export const profileAssignmentSchema = z.strictObject({
  profileId: z.union([z.uuid(), z.enum(["admin", "manager", "support", "service", "sales", "finance"])]),
  profileVersion: z.number().int().positive(),
  groups: z.array(z.uuid()).max(30),
  departments: z.array(z.uuid()).max(150).optional(),
  departmentRevision: z.number().int().nonnegative().optional(),
  connections: z.array(z.string().min(1).max(250)).max(250),
  confirmAdmin: z.boolean().optional(),
});
export type ProfileAssignment = z.infer<typeof profileAssignmentSchema>;

function visible(policy: CrmPolicy, key: CrmModule, limited: boolean, confidential: boolean) {
  if (key === "settings" && (limited || confidential || policy.scope !== "all" || !policy.triage)) return false;
  if (key === "emailMarketing" && policy.modules.contacts !== "operate") return false;
  return moduleLevel({ role: "member", access: { memberId: "", policy, confidential, connectionLimited: limited } }, key) !== "none";
}

export function profileBlockReason(policy: CrmPolicy, key: CrmModule): string {
  if (key === "settings") return "Exclusivo da administração.";
  if (key === "marketing") return "Módulo indisponível.";
  if (key === "emailMarketing" && policy.modules.contacts !== "operate") return "Exige permissão para operar Contatos.";
  const test: CrmPolicy = { ...policy, modules: { ...policy.modules, [key]: "operate" } };
  return visible(test, key, false, false) ? "" : "Exige todas as conversas e a fila sem responsável.";
}

export function actionBlockReason(policy: CrmPolicy, key: SensitivePermission): string {
  if (key === "managePermissions") return "A gestão de permissões não é delegada por perfil.";
  const mod: CrmModule = key in emailActions ? "emailMarketing" : key === "cancelBilling" ? "finance"
    : key === "launchCampaigns" ? "campaigns" : key === "platformSupport" ? "inbox" : "contacts";
  const read = key === "analyzeEmailCampaigns";
  if (visible(policy, mod, false, false) && (read || policy.modules[mod] === "operate")) return "";
  return `Exige permissão para ${read ? "consultar" : "operar"} ${modules[mod]}.`;
}

export function effectiveProfilePolicy(profile: AccessProfile, connectionLimited: boolean, confidential: boolean): CrmPolicy {
  const p = profile.policy;
  const result: CrmPolicy = { scope: p.scope, triage: p.triage, modules: {}, actions: [] };
  for (const key of moduleKeys) {
    if (visible(p, key, connectionLimited, confidential)) result.modules[key] = p.modules[key]!;
  }
  result.actions = permissionKeys.filter(key => p.actions.includes(key) &&
    (key === "managePermissions" || !actionBlockReason(result, key)));
  return result;
}

export function sanitizeProfilePolicy(policy: CrmPolicy): CrmPolicy {
  const result = effectiveProfilePolicy(model("", "", "", policy), false, false);
  delete result.modules.settings;
  result.actions = result.actions.filter(k => k !== "managePermissions");
  return result;
}
