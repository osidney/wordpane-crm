import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { marketingPriority } from "@/server/my-day/marketing";

const sql = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: vi.fn() }));

const owner = { userId: "pessoa", organizationId: "empresa", role: "owner" };
const now = Date.parse("2026-12-31T15:30:00.000Z");
const yesterday = now - 86_400_000;
const account = {
  id: "123", provider: "meta", source: "direct", name: "Nome privado",
  currency: "BRL", timezone: "UTC", synced_at: new Date(now), sync_error: null,
};

function active(...accounts: unknown[]) {
  sql.mockResolvedValueOnce([{}]).mockResolvedValueOnce(accounts);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  sql.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Prioridade de Marketing no Meu dia", () => {
  it.each(["admin", "member"])("não consulta contas para %s", async (role) => {
    expect(await marketingPriority({ ...owner, role })).toBeNull();
    expect(sql).not.toHaveBeenCalled();
  });

  it("exige módulo instalado e contas ativas da empresa atual", async () => {
    sql.mockResolvedValueOnce([]);
    expect(await marketingPriority(owner)).toBeNull();
    expect(sql).toHaveBeenCalledTimes(1);
    active();
    expect(await marketingPriority(owner)).toBeNull();
    expect(sql).toHaveBeenCalledTimes(3);
    for (const [parts, org] of sql.mock.calls) {
      expect(org).toBe(owner.organizationId);
      expect(parts.join("?")).toContain("organization_id=?");
    }
    expect(sql.mock.calls[0]![0].join("?")).toContain("module='marketing'");
    expect(sql.mock.calls[2]![0].join("?")).toContain("and enabled");
  });

  it("omite fuso diferente, primeira coleta pendente, período sem dados e limite de 24h exatas", async () => {
    active(account, { ...account, synced_at: null }, { ...account, synced_at: new Date(yesterday) });
    expect(await marketingPriority(owner)).toBeNull();
    expect(sql).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(sql.mock.calls)).not.toMatch(/marketing_daily|utm_|attribution|marketing_paid_guard/);
  });

  it("destaca uma falha antes do atraso e não expõe o erro técnico ou o identificador da conta", async () => {
    active(
      { ...account, provider: "google", synced_at: new Date(yesterday - 1000) },
      { ...account, synced_at: null, sync_error: "token privado" },
      { ...account, provider: "google", sync_error: "outro erro" },
    );
    expect(await marketingPriority(owner)).toEqual({
      label: "Marketing · Meta Ads", title: "Falha ao sincronizar anúncios",
      action: "Revisar conexão", href: "/marketing?section=accounts",
    });
  });

  it("distingue uma coleta confirmada há mais de 24h de uma falha de conexão", async () => {
    active({ ...account, provider: "google", synced_at: new Date(yesterday - 1).toISOString() });
    expect(await marketingPriority(owner)).toEqual({
      label: "Marketing · Google Ads", title: "Anúncios sem atualização há mais de 24h",
      action: "Ver contas", href: "/marketing?section=accounts",
    });
  });

  it("consulta somente proteções que continuam pendentes na conta ativa e abre o histórico filtrado", async () => {
    active({ ...account, source: "zernio" });
    sql.mockResolvedValueOnce([{ provider: "meta", account_id: account.id }]);
    expect(await marketingPriority(owner)).toEqual({
      label: "Marketing · Meta Ads", title: "Proteção de campanha em revisão",
      action: "Ver campanha", href: "/marketing?section=especialista&provider=meta&account=123",
    });
    const [parts, org, user] = sql.mock.calls[2]!;
    expect([org, user]).toEqual([owner.organizationId, owner.userId]);
    const query = parts.join("?");
    expect(query).toContain("g.state='review'");
    expect(query).toContain("a.enabled and a.source='zernio'");
    expect(query).toContain("newer.approved_at>g.approved_at");
    expect(query).toContain("c.outcome='accepted'");
    active({ ...account, source: "zernio" });
    sql.mockResolvedValueOnce([]);
    expect(await marketingPriority(owner)).toBeNull();
  });

  it("mantém o Meu Dia disponível se a consulta opcional falhar e evita registrar dados internos", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    active({ ...account, source: "zernio" });
    sql.mockRejectedValueOnce(new Error("conteúdo confidencial"));
    expect(await marketingPriority(owner)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]).toEqual(["[Meu dia] Não foi possível consultar as pendências de Marketing."]);
  });
});
