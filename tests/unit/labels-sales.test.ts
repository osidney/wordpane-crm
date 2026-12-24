import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/analytics/sales/route";

const { sql, contacts } = vi.hoisted(() => ({
  sql: vi.fn(() => []),
  contacts: vi.fn(() => true),
}));
vi.mock("@/lib/api", () => ({
  withAuth: (f: (session: { organizationId: string }, req: Request) => Promise<Response>) =>
    (req: Request) => f({ organizationId: "empresa" }, req),
}));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: contacts }));
vi.mock("@/server/analytics/report-access", () => ({ legacyResultsAccess: () => true }));
vi.mock("@/server/branding", () => ({ getBranding: () => ({ currency: "BRL" }) }));
vi.mock("@/server/analytics/sales", () => ({ salesBlock: () => ({ kpis: {} }) }));
vi.mock("@/server/analytics/period", () => ({
  periodFromRequest: () => ({
    start: new Date("2026-12-01T03:00:00Z"),
    end: new Date("2027-01-01T03:00:00Z"),
  }),
}));
const request = () => GET(new Request("http://localhost/api/analytics/sales"));
it("serializa as datas antes da consulta das etiquetas, preservando os limites UTC", async () => {
  sql.mockClear();
  expect(await (await request()).json()).toEqual({ kpis: {}, labels: [] });
  expect(sql).toHaveBeenCalledWith(expect.anything(), "BRL", "empresa",
    "2026-12-01T03:00:00.000Z", "2027-01-01T03:00:00.000Z", expect.anything());
});
it("omite etiquetas sem acesso aos contatos", async () => {
  sql.mockClear();
  contacts.mockReturnValueOnce(false);
  expect(await (await request()).json()).toEqual({ kpis: {} });
  expect(sql).not.toHaveBeenCalled();
});
