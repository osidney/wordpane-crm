import { beforeEach, describe, it, expect, vi } from "vitest";
import { manage } from "@/app/(app)/notas-fiscais/actions";
import { cityCode } from "@/lib/fiscal-cities";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  admin: vi.fn(),
  enabled: vi.fn(),
  redirect: vi.fn(),
  saveNational: vi.fn(),
  removeCertificate: vi.fn(),
  saveSettings: vi.fn(),
  draft: vi.fn(),
  settings: vi.fn(),
  receivedCharges: vi.fn(),
  operate: vi.fn(),
  reviseDraft: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.session }));
vi.mock("@/server/commerce-access", () => ({
  commerceAdmin: mocks.admin,
  fiscalEnabled: mocks.enabled,
}));
vi.mock("@/server/fiscal/national-settings", () => mocks);
vi.mock("@/server/fiscal/service", () => mocks);
vi.mock("@/server/fiscal/drafts", () => mocks);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const owner = { userId: "u", organizationId: "a", role: "owner" };
const id = "aa034528-66d4-46ae-99c6-e991f73db3c9";
function form(fields: Record<string, string> = {}) {
  const input = new FormData();
  for (const [k, v] of Object.entries({
    organizationId: "outra",
    action: "config",
    provider: "nacional",
    cnpj: "11.222.333/0001-81",
    environment: "sandbox",
    municipality: "3550308",
    series: "2",
    regime: "mei",
    code: "010601",
    service: "Consultoria",
    password: " exemplo fictício ",
    ...fields,
  }))
    input.set(k, v);
  return input;
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue(owner);
  mocks.enabled.mockResolvedValue(true);
  mocks.admin.mockReturnValue(true);
  mocks.settings.mockResolvedValue({
    environment: "sandbox",
    provider: "nacional",
  });
});
describe("Ações de NFS-e", () => {
  it("somente o proprietário da organização da sessão envia a configuração A1", async () => {
    const f = form();
    await manage(f);
    expect(mocks.saveNational).toHaveBeenCalledWith(
      "a",
      expect.objectContaining({
        national: {
          cnpj: "11222333000181",
          series: "00002",
          municipality: "3550308",
          regime: "mei",
        },
        automatic: false,
        manualOnly: false,
      }),
      f,
      "u",
    );
    expect(mocks.saveNational.mock.calls[0]![1]).not.toHaveProperty("password");
    expect(mocks.saveNational.mock.calls[0]![2].get("password")).toBe(
      " exemplo fictício ",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/notas-fiscais?ok=salvo");
  });
  it("aplica as permissões mesmo sem a interface", async () => {
    mocks.enabled.mockResolvedValueOnce(false);
    await expect(manage(form())).rejects.toThrow(/Acesso negado/);
    mocks.admin.mockReturnValueOnce(false);
    await expect(manage(form())).rejects.toThrow(/Acesso negado/);
    mocks.session.mockResolvedValue({ ...owner, role: "admin" });
    await manage(form());
    await manage(form({ action: "removeCertificate", confirm: "on" }));
    expect(mocks.saveNational).not.toHaveBeenCalled();
    expect(mocks.removeCertificate).not.toHaveBeenCalled();
    expect(mocks.saveSettings).not.toHaveBeenCalled();
  });
  it("exige confirmação para remover e para operar uma nota", async () => {
    for (const action of [
      "removeCertificate",
      "issue",
      "cancel",
      "discard",
      "replace",
    ])
      await manage(form({ id, action }));
    expect(mocks.removeCertificate).not.toHaveBeenCalled();
    expect(mocks.operate).not.toHaveBeenCalled();
    expect(mocks.reviseDraft).not.toHaveBeenCalled();
    await manage(form({ action: "removeCertificate", confirm: "on" }));
    expect(mocks.removeCertificate).toHaveBeenCalledWith("a", "u");
    await manage(form({ action: "issue", id, confirm: "on" }));
    expect(mocks.operate).toHaveBeenCalledWith("a", id, "issue", "", "u");
  });
  it("bloqueia combinação inválida de município, regime, série ou modo", async () => {
    const invalid: Record<string, string>[] = [
      { municipality: "9999999" },
      { regime: "simples" },
      { code: "10" },
      { series: "50000" },
      { automatic: "on" },
      { totalRate: "5" },
    ];
    for (const fields of invalid) await manage(form(fields));
    expect(mocks.saveNational).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.redirect.mock.calls)).not.toMatch(
      /fictício|333\/0001/,
    );
    expect(cityCode("Sao Paulo", "sp")).toBe("3550308");
    expect(cityCode("São Paulo", "RS")).toBeUndefined();
  });
  it("valida o regime do Simples e lê percentual com vírgula", async () => {
    await manage(
      form({ regime: "simples", totalRate: "7,45", manualOnly: "1" }),
    );
    expect(mocks.saveNational.mock.calls[0]![1]).toMatchObject({
      manualOnly: true,
      national: { totalRate: 7.45 },
    });
  });
  it("exige uma cobrança selecionada e não permite trocar de ambiente pelo formulário", async () => {
    await manage(form({ action: "charge", charge: "" }));
    await manage(
      form({ action: "charge", environment: "production", charge: "pay_1" }),
    );
    expect(mocks.receivedCharges).not.toHaveBeenCalled();
    expect(mocks.draft).not.toHaveBeenCalled();
  });
  it("resolve a cobrança do Inter no servidor e não emite ao vincular", async () => {
    const charge = "inter:" + id;
    const fields = { action: "charge", charge, contact: "outro", amount: "1", description: "adulterada", competence: "2026-01-10" };
    mocks.receivedCharges.mockResolvedValueOnce([]);
    await manage(form(fields));
    expect(mocks.draft).not.toHaveBeenCalled();
    expect(mocks.redirect).toHaveBeenLastCalledWith(expect.stringContaining("&inter=" + id));
    mocks.receivedCharges.mockResolvedValueOnce([{
      paymentId: charge, contactId: "original", amount: 12300, description: "Consultoria", provider: "nacional",
    }]);
    mocks.draft.mockResolvedValueOnce({ id });
    await manage(form(fields));
    expect(mocks.receivedCharges).toHaveBeenLastCalledWith("a", "sandbox", charge);
    expect(mocks.draft).toHaveBeenCalledWith("a", expect.objectContaining({
      paymentId: charge, contactId: "original", amount: 12300, description: "Consultoria", competence: "2026-01-10",
    }), expect.anything(), "u");
    expect(mocks.redirect).toHaveBeenLastCalledWith("/notas-fiscais?ok=rascunho&nota=" + id);
    expect(mocks.operate).not.toHaveBeenCalled();
  });
});
