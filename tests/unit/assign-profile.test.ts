import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssignProfile } from "@/components/settings/assign-profile";
import { issueLink } from "@/components/settings/team-invitation-links";
import { builtinProfiles, type ProfileDirectory, type ProfileMember } from "@/lib/auth/access-profiles";

const member: ProfileMember = {
  id: "m1", name: "Ana", email: "ana@example.com", policy: null, profileId: null, revision: 1,
  groups: [], connections: [], departments: [], current: false, role: "member", invitationPending: false,
};
const data: ProfileDirectory = {
  profiles: builtinProfiles, members: [member], groups: [{ id: "g1", name: "Recepção" }],
  departments: [{ id: "d1", name: "Operações" }], departmentRevision: 2,
  connections: [{ name: "Celular", key: "whatsapp:1", channel: "WhatsApp", restricted: true }],
  pending: [], history: [], confidential: false, support: false,
};
function form(initialProfileId?: string, person?: ProfileMember, smtpEnabled = true) {
  return renderToStaticMarkup(createElement(AssignProfile, {
    data, member: person, initialProfileId, smtpEnabled, onCancel: vi.fn(), onSuccess: vi.fn(), onProfileCreated: vi.fn(),
  }));
}

describe("Atribuição do perfil da equipe", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("oferece o perfil antes do convite e separa departamento, atendimento e conexões", () => {
    const html = form();
    for (const text of ["Criar perfil", "Suporte", "Acesso efetivo", "Operações", "Recepção", "Celular",
      "Por link", "Por e-mail", "Senha temporária", "Revisar convite"]) expect(html).toContain(text);
    expect(html).not.toContain("Gerar link");
  });

  it("informa módulos bloqueados na prévia de um gestor sem a conexão restrita", () => {
    const html = form("manager");
    expect(html).toContain("Acesso limitado pelas conexões");
    expect(html).toContain("Resultados");
  });

  it("bloqueia administrador sem e-mail e exige confirmar as conexões", () => {
    const html = form("admin", undefined, false);
    expect(html).toContain("Configure o SMTP");
    expect(html).toContain("Marque todas as conexões restritas");
    expect(html).not.toContain("Por link");
    expect(html).not.toContain("Senha temporária");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Revisar convite/);
  });

  it("preserva uma conta sem perfil até escolha explícita e protege proprietário e usuário atual", () => {
    expect(form(undefined, member)).toContain("Selecione um perfil");
    for (const person of [{ ...member, role: "owner" }, { ...member, current: true }]) {
      const html = form(undefined, person);
      expect(html).toContain("Não é possível alterar");
      expect(html).not.toContain("Revisar alteração");
    }
  });

  it("envia as escolhas ao criar e apenas o identificador ao renovar o link", async () => {
    const fetch = vi.fn(async (_url: string, _options: RequestInit) =>
      Response.json({ url: "https://example.com/convite#exemplo", expiresAt: "2030-01-01" }));
    vi.stubGlobal("fetch", fetch);
    const contact = { name: "Ana", email: "ana@example.com", assignment: {
      profileId: "support", profileVersion: 1, groups: ["g1"], connections: ["whatsapp:1"],
      departments: ["d1"], departmentRevision: 2,
    } };
    await issueLink(contact);
    await issueLink({ id: "convite", ...contact });
    expect(fetch.mock.calls.map(([, options]) => JSON.parse(String(options.body)))).toEqual([contact, { id: "convite" }]);
  });
});
