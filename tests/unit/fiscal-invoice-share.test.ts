import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InvoiceShare, openInvoiceDraft } from "@/app/(app)/notas-fiscais/invoice-share";
import { invoiceConversation } from "@/app/(app)/notas-fiscais/invoice-share-target";
import { guardarBorrador, leerBorrador } from "@/lib/borradores";

const { session, admin, enabled, access, sql } = vi.hoisted(() => ({
  session: vi.fn(),
  admin: vi.fn(),
  enabled: vi.fn(),
  access: vi.fn(),
  sql: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: session }));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: access }));
vi.mock("@/server/commerce-access", () => ({ commerceAdmin: admin, fiscalEnabled: enabled }));

const target = { number: "998", key: "1234567890".repeat(5), contactId: "contact-1" };
const props = {
  environment: "production",
  provider: "nacional",
  state: "issued",
  number: target.number,
  accessKey: target.key,
  local: false,
};
const url = "https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=" + target.key;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  session.mockResolvedValue({ organizationId: "org-a" });
  admin.mockReturnValue(true);
  access.mockReturnValue(true);
  enabled.mockResolvedValue(true);
  sql.mockResolvedValue([{ id: "conversation-1" }]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("NFS-e · compartilhar com o cliente", () => {
  it.each([
    { environment: "sandbox" },
    { state: "cancelled" },
    { state: "replaced" },
    { state: "pending" },
    { provider: "asaas" },
    { local: true },
    { number: "123\noutra" },
    { accessKey: "chave inválida" },
  ])("oculta a mensagem fora do contexto autorizado (%o)", (override) => {
    expect(renderToStaticMarkup(createElement(InvoiceShare, { ...props, ...override }))).toBe("");
  });

  it("apresenta somente número e link público, sem URL de entrega ou envio", () => {
    const html = renderToStaticMarkup(createElement(InvoiceShare, props));
    expect(html).toContain("NFS-e nº 998");
    expect(html).toContain(url.replace("&", "&amp;"));
    expect(html).toContain("Copiar mensagem");
    expect(html).toContain("Copiar link de consulta");
    expect(html).not.toMatch(/Preparar no WhatsApp|wa\.me|mailto:|href=/);
    const allowed = renderToStaticMarkup(
      createElement(InvoiceShare, { ...props, contactId: target.contactId }),
    );
    expect(allowed).toContain("Preparar no WhatsApp");
    expect(allowed).not.toContain(target.contactId);
  });

  it("confere permissões do financeiro e da caixa, módulo e ambiente no servidor", async () => {
    session.mockResolvedValueOnce(null);
    expect(await invoiceConversation(target)).toBeNull();
    admin.mockReturnValueOnce(false);
    expect(await invoiceConversation(target)).toBeNull();
    access.mockReturnValueOnce(false);
    expect(await invoiceConversation(target)).toBeNull();
    expect(access).toHaveBeenCalledWith(expect.anything(), "inbox", true);
    enabled.mockResolvedValueOnce(false);
    expect(await invoiceConversation(target)).toBeNull();
    expect(enabled).toHaveBeenCalledWith("org-a");
    expect(await invoiceConversation({ ...target, conversationId: "fraude" })).toBeNull();
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    expect(await invoiceConversation(target)).toBeNull();
    expect(sql).not.toHaveBeenCalled();
  });

  it("confere a nota na organização e aceita uma única conversa ativa individual", async () => {
    sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "c1" }, { id: "c2" }]);
    expect(await invoiceConversation(target)).toBeNull();
    expect(await invoiceConversation(target)).toBeNull();
    expect(await invoiceConversation(target)).toBe("conversation-1");
    const [strings, ...values] = sql.mock.calls[0]!;
    expect(values).toEqual(["org-a", target.contactId, target.key, target.number]);
    const query = strings.join("?");
    expect(query).toContain("f.organization_id=? and f.contact_id=?");
    expect(query).toContain(
      "f.provider='nacional' and f.environment='production' and f.state='issued'",
    );
    expect(query).toContain("p.wa_identity not like '%@g.us'");
    expect(query).toContain("c.channel='whatsapp' and not c.is_test and not c.archived");
    expect(query).toContain("not c.crm_confidential");
    expect(query).not.toMatch(/\b(insert|update|delete)\b/i);
  });

  it("preserva rascunho diferente e abre o editor sem colocar o conteúdo na URL", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    const assign = vi.fn();
    vi.stubGlobal("window", {
      localStorage: storage,
      location: { assign },
      dispatchEvent: vi.fn(),
    });
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    guardarBorrador("responder", "c1", "Mensagem anterior");
    expect(openInvoiceDraft("c1", url)).toContain("já tem um rascunho");
    expect(leerBorrador("responder", "c1")).toBe("Mensagem anterior");
    expect(assign).not.toHaveBeenCalled();
    expect(openInvoiceDraft("c2", url)).toBe("");
    expect(leerBorrador("responder", "c2")).toBe(url);
    expect(assign).toHaveBeenCalledWith("/inbox?conversation=c2");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("informa falha de armazenamento sem abandonar a tela", () => {
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    expect(openInvoiceDraft("c1", url)).toContain("Não foi possível salvar");
    expect(assign).not.toHaveBeenCalled();
  });
});
