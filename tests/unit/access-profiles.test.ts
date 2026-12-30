import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AccessProfiles, ProfileDiff, ProfileEditor, ProfileSummary,
} from "@/components/settings/access-profiles";
import {
  actionBlockReason, builtinProfiles, effectiveProfilePolicy, profileAssignmentSchema,
  profileBlockReason, sanitizeProfilePolicy, type AccessProfile, type ProfileDirectory,
} from "@/lib/auth/access-profiles";
import { accessSchema, modules, permissions, type CrmPolicy } from "@/lib/auth/crm-access";

const model = (id: string) => builtinProfiles.find(p => p.id === id)!;
const support = model("support");
const manager = model("manager");
const custom: AccessProfile = {
  ...support, id: "8c359a0d-f418-43cb-aed2-f95e64560a70", builtin: false, name: "Suporte externo",
};
const member = {
  name: "Ana", role: "member", profileId: custom.id, policy: custom.policy, groups: [], connections: [],
  departments: [], revision: 1, current: false,
};
const directory: ProfileDirectory = {
  profiles: [...builtinProfiles, custom], connections: [], groups: [], departments: [], departmentRevision: 0,
  members: [
    { ...member, id: "m1", email: "ana@example.org", invitationPending: false },
    { ...member, id: "m2", email: "mia@example.org", name: "Mia", invitationPending: true },
  ],
  pending: [{ id: "i1", name: "Leo", profileId: custom.id }],
  confidential: false, support: false, history: [],
};
const noop = () => {};
const catalog = (selected: string) => renderToStaticMarkup(createElement(AccessProfiles, {
  data: directory, selected, onSelect: noop, onUse: noop, onMembers: noop, onEdit: noop,
}));

describe("Catálogo e permissões de perfis de acesso", () => {
  it("expõe seis modelos válidos sem delegar propriedade ou gestão de acessos", () => {
    expect(builtinProfiles.map(p => p.id).sort()).toEqual(["admin", "finance", "manager", "sales", "service", "support"]);
    for (const profile of builtinProfiles) {
      expect(accessSchema.parse(profile.policy)).toEqual(profile.policy);
      expect(profile.policy.actions).not.toContain("managePermissions");
      expect(profile.policy.actions).not.toContain("platformSupport");
      if (profile.id !== "admin") expect(profile.policy.modules.settings).toBeUndefined();
    }
    expect(support.policy.scope).toBe("team");
    expect(support.policy.modules.pipeline).toBe("read");
    expect(model("service").policy.scope).toBe("mine");
    expect(model("sales").policy.modules.pipeline).toBe("operate");
    expect(manager.policy.modules.finance).toBe("read");
    expect(manager.policy.actions).toEqual([]);
    expect(model("finance").policy.modules).toEqual({ finance: "operate" });
    expect(model("finance").policy.actions).not.toContain("cancelBilling");
  });

  it("a atribuição aceita IDs e versões, nunca políticas, papéis ou chaves extras fornecidas pelo cliente", () => {
    const assignment = { profileId: custom.id, profileVersion: 1, groups: [], connections: [] };
    for (const profile of directory.profiles) {
      expect(profileAssignmentSchema.safeParse({ ...assignment, profileId: profile.id }).success).toBe(true);
    }
    for (const invalid of [
      { role: "admin" }, { policy: manager.policy }, { profileId: "owner" },
      { profileVersion: 0 }, { groups: ["qualquer"] }, { connections: [""] },
    ]) {
      expect(profileAssignmentSchema.safeParse({ ...assignment, ...invalid }).success).toBe(false);
    }
  });

  it("normaliza o perfil sem transformar modelos em administradores e sem mutar o rascunho", () => {
    const raw: CrmPolicy = {
      scope: "all", triage: true, modules: { settings: "operate", marketing: "operate", inbox: "operate", finance: "read" },
      actions: ["managePermissions", "cancelBilling", "platformSupport", "platformSupport"],
    };
    const before = structuredClone(raw);
    const clean = sanitizeProfilePolicy(raw);
    expect(clean.modules).toEqual({ inbox: "operate", finance: "read" });
    expect(clean.actions).toEqual(["platformSupport"]);
    expect(sanitizeProfilePolicy(clean)).toEqual(clean);
    expect(raw).toEqual(before);
    expect(actionBlockReason(raw, "managePermissions")).not.toBe("");
    expect(profileBlockReason(raw, "settings")).not.toBe("");
  });

  it("respeita escopo, fila, conversas confidenciais e visibilidade das conexões", () => {
    expect(effectiveProfilePolicy(manager, false, false).modules.results).toBe("read");
    for (const policy of [
      effectiveProfilePolicy(manager, true, false), effectiveProfilePolicy(manager, false, true),
      sanitizeProfilePolicy({ ...manager.policy, scope: "team" }),
      sanitizeProfilePolicy({ ...manager.policy, triage: false }),
    ]) {
      expect(policy.modules.results).toBeUndefined();
      expect(policy.modules.proposals).toBeUndefined();
      expect(policy.modules.campaigns).toBeUndefined();
      expect(policy.modules.pipeline).toBe("operate");
    }
    expect(profileBlockReason(support.policy, "campaigns")).not.toBe("");
    expect(profileBlockReason(manager.policy, "campaigns")).toBe("");
  });

  it("distingue consulta de resultados de e-mail e envio, exigindo operação de Contatos", () => {
    const policy: CrmPolicy = {
      scope: "all", triage: true, modules: { contacts: "operate", emailMarketing: "read" },
      actions: ["analyzeEmailCampaigns", "sendEmailCampaigns"],
    };
    expect(sanitizeProfilePolicy(policy).actions).toEqual(["analyzeEmailCampaigns"]);
    expect(actionBlockReason(policy, "sendEmailCampaigns")).not.toBe("");
    const limited = { ...policy, modules: { ...policy.modules, contacts: "read" as const } };
    expect(profileBlockReason(limited, "emailMarketing")).toContain("Contatos");
    expect(sanitizeProfilePolicy(limited).actions).toEqual([]);
    expect(sanitizeProfilePolicy(limited).modules.emailMarketing).toBeUndefined();
  });
});

describe("Equipe e acesso · prévias de permissões", () => {
  it("mostra os perfis da empresa e separa usuários, e-mails pendentes e convites por link", () => {
    const html = catalog(custom.id);
    expect(html).toContain("Da empresa");
    expect(html).toContain("Editar perfil");
    expect(html).toContain("Ver 1 usuário deste perfil");
    expect(html).toContain("2 convites pendentes");
    expect(html).toContain("Usar no convite");
  });

  it("permite duplicar Suporte, sem oferecer cópia ou edição de Administrador", () => {
    expect(catalog(support.id)).toContain("Duplicar perfil");
    const admin = catalog("admin");
    expect(admin).not.toContain("Duplicar perfil");
    expect(admin).not.toContain("Editar perfil");
    expect(admin).toContain("Só o proprietário");
  });

  it("mostra o impacto da edição e cria um perfil separado quando o editor está no convite", () => {
    const props = { data: directory, base: custom, duplicate: false, onCancel: noop, onSaved: noop };
    const edit = renderToStaticMarkup(createElement(ProfileEditor, props));
    expect(edit).toContain("3 pessoas");
    expect(edit).toContain("Revisar alterações");
    const invite = renderToStaticMarkup(createElement(ProfileEditor, { ...props, inline: true }));
    expect(invite).toContain("Salvar e usar perfil");
    expect(invite).not.toContain("Revisar alterações");
    const copy = renderToStaticMarkup(createElement(ProfileEditor, { ...props, base: support, duplicate: true }));
    expect(copy).toContain("Suporte N2");
    expect(copy).not.toContain("Administrador");
  });

  it("explica módulos indisponíveis pela conexão e compara níveis, fila e ações sensíveis", () => {
    const html = renderToStaticMarkup(createElement(ProfileSummary, {
      profile: manager, confidential: false, connectionLimited: true,
    }));
    expect(html).toContain("Acesso limitado pelas conexões");
    expect(html).toContain(modules.results);
    const diff = renderToStaticMarkup(createElement(ProfileDiff, {
      before: support.policy, after: { ...manager.policy, triage: false, actions: ["exportContacts"] },
    }));
    expect(diff).toContain(modules.pipeline);
    expect(diff).toContain("Fila sem responsável");
    expect(diff).toContain(permissions.exportContacts);
    expect(diff).not.toContain(modules.tasks);
  });
});
