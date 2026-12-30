import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";

const mocks = vi.hoisted(() => {
  const tx = vi.fn();
  const sql = Object.assign(vi.fn(), { begin: vi.fn((run) => run(tx)) });
  return {
    sql, tx,
    session: vi.fn(),
    pause: vi.fn(),
    redirect: vi.fn(),
  };
});

vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: mocks.session }));
vi.mock("@/lib/db", async original => ({
  ...await original<typeof import("@/lib/db")>(),
  getSql: () => mocks.sql,
}));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => false }));
vi.mock("@/server/asaas/access", () => ({ asaasEnabled: () => false }));
vi.mock("@/server/uazapi/settings", () => ({ uazEnabled: () => false }));
vi.mock("@/server/instagram/automation-store", () => ({ canManageInstagramAutomations: () => false }));
vi.mock("@/server/followup/service", () => ({ mayManageRules: () => false }));
vi.mock("@/server/email-marketing/module", () => ({ pauseEmailMarketing: mocks.pause }));
vi.mock("@/server/access/scope", () => ({ readCrmAccess: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound() { throw new Error("404"); },
  redirect: mocks.redirect,
}));

import Modules from "@/app/(app)/settings/modules/page";
import ModulePage from "@/app/(app)/settings/modules/[id]/page";
import { activateModule, deactivateModule } from "@/app/(app)/settings/modules/actions";

const admin: SessionContext = { role: "admin", organizationId: "org1", userId: "u1" };
const readOnly: SessionContext = {
  ...admin,
  access: {
    memberId: "m1", confidential: false,
    policy: { scope: "all", triage: true, modules: { settings: "read" }, actions: [] },
  },
};
const id = "email_marketing";
const detail = () => ModulePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });

function limitedAdmin(emailMarketing: "read" | "none"): SessionContext {
  return {
    ...admin,
    access: {
      memberId: "m1", confidential: false,
      policy: {
        scope: "all", triage: true, actions: [],
        modules: { contacts: "operate", settings: "operate", emailMarketing },
      },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue(admin);
  mocks.sql.mockResolvedValue([{ installed: [id], email_sending: false }]);
});

describe("E-mail marketing em Configurações → Módulos", () => {
  it("oferece ativação mesmo com dados antigos e outros módulos de marketing em uso", async () => {
    mocks.sql.mockResolvedValue([{ installed: ["campaigns", "marketing", "mailbox"], email_sending: true }]);
    const html = renderToStaticMarkup(await Modules());
    expect(html).toContain('aria-label="Ativar E-mail marketing"');
    expect(html).not.toContain('aria-label="Gerenciar E-mail marketing"');
    expect(html).not.toContain("Envio por SMTP habilitado");
    const page = renderToStaticMarkup(await detail());
    expect(page).toContain("E-mail marketing desativado");
    expect(page).toContain("Ativar módulo");
    expect(page).not.toContain('href="/email-marketing');
  });

  it.each([true, false])("exibe o módulo ativo com envio por SMTP = %s", async (sending) => {
    mocks.sql.mockResolvedValue([{ installed: [id], email_sending: sending }]);
    const html = renderToStaticMarkup(await Modules());
    expect(html).toContain('aria-label="Gerenciar E-mail marketing"');
    expect(html).toContain('href="/settings/modules/email_marketing"');
    expect(html).toContain(sending ? "Envio por SMTP habilitado" : "Envio por SMTP desabilitado");
  });

  it("ativa somente o módulo da organização da sessão", async () => {
    await activateModule(id);
    expect(mocks.sql).toHaveBeenCalledTimes(1);
    expect(mocks.sql).toHaveBeenCalledWith(expect.anything(), admin.organizationId, id);
    expect(mocks.sql.mock.calls[0]?.[0].join(" ")).toContain("insert into settings_module");
    expect(mocks.sql.begin).not.toHaveBeenCalled();
    expect(mocks.redirect).toHaveBeenCalledWith("/settings/modules/email_marketing");
  });

  it("remove o módulo e depois pausa a operação na mesma transação", async () => {
    await deactivateModule(id);
    expect(mocks.sql.begin).toHaveBeenCalledTimes(1);
    expect(mocks.tx).toHaveBeenCalledWith(expect.anything(), admin.organizationId, id);
    expect(mocks.tx.mock.calls[0]?.[0].join(" ")).toContain("delete from settings_module");
    expect(mocks.pause).toHaveBeenCalledWith(mocks.tx, admin.organizationId);
    expect(mocks.tx).toHaveBeenCalledBefore(mocks.pause);
    expect(mocks.redirect).toHaveBeenCalledWith("/settings/modules/email_marketing");
  });

  it("propaga falha na pausa para abortar a transação", async () => {
    mocks.pause.mockRejectedValueOnce(new Error("falha na pausa"));
    await expect(deactivateModule(id)).rejects.toThrow("falha na pausa");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("omite o cartão para administradores com acesso de leitura às configurações", async () => {
    mocks.session.mockResolvedValue(readOnly);
    expect(renderToStaticMarkup(await Modules())).not.toContain("E-mail marketing");
    await expect(detail()).rejects.toThrow("404");
  });

  it.each([
    null, readOnly, { ...admin, role: "member" },
    { ...admin, access: { memberId: "m1", confidential: true, policy: null } },
  ])("recusa alteração do módulo sem permissão de gerenciar configurações (%#)", async (session) => {
    mocks.session.mockResolvedValue(session);
    await expect(activateModule(id)).rejects.toThrow("404");
    await expect(deactivateModule(id)).rejects.toThrow("404");
    expect(mocks.sql).not.toHaveBeenCalled();
    expect(mocks.sql.begin).not.toHaveBeenCalled();
    expect(mocks.pause).not.toHaveBeenCalled();
  });

  it("mostra os atalhos e informa sobre a pausa e a preservação dos dados", async () => {
    const html = renderToStaticMarkup(await detail());
    expect(html).toContain("Módulo ativo");
    expect(html).toContain("Envio por SMTP desabilitado");
    expect(html).toContain('href="/email-marketing?aba=configuracoes"');
    expect(html).toContain('href="/email-marketing"');
    expect(html).toContain("SPF, DKIM e DMARC");
    expect(html).toContain("pausa os envios e as automações");
    expect(html).toContain("dados e o histórico ficam salvos");
  });

  it("permite abrir o módulo sem oferecer configuração de SMTP a quem não pode configurar", async () => {
    mocks.session.mockResolvedValue(limitedAdmin("read"));
    const html = renderToStaticMarkup(await detail());
    expect(html).toContain('href="/email-marketing"');
    expect(html).not.toContain("?aba=configuracoes");
  });

  it("orienta quem administra módulos sem ter acesso às campanhas", async () => {
    mocks.session.mockResolvedValue(limitedAdmin("none"));
    const html = renderToStaticMarkup(await detail());
    expect(html).not.toContain('href="/email-marketing');
    expect(html).toContain("revise suas permissões");
    expect(html).toContain("Desativar módulo");
  });
});
