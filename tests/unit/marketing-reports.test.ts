import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { marketingPdf } from "@/server/marketing/pdf";
import {
  archives,
  getSnapshot,
  makeReport,
  monthlyReports,
  previousMonth,
  shareReport,
  snapshot,
} from "@/server/marketing/reports";
import { moduleLevel } from "@/lib/auth/crm-access";
import { empty } from "@/server/marketing/analytics/report";
import type { MarketingReport } from "@/lib/marketing";
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/branding", () => ({ getBranding: async () => brand }));
vi.mock("@/server/marketing/analytics", () => ({
  getMarketingReport: async () => data,
}));
let db: ReturnType<typeof postgres>;
const brand = { name: "Agência 😊", accent: "#008958" };
const data = {
  start: "2026-02-01",
  end: "2026-02-28",
  currency: "BRL",
  totals: empty(),
  previous: empty(),
  leads: [{ name: "NÃO COMPARTILHAR" }],
  campaigns: [
    {
      ...empty(),
      name: "Anúncios com acentos",
      provider: "meta",
      accountId: "NÃO COMPARTILHAR",
      ads: [{ creativeUrl: "NÃO COMPARTILHAR" }],
    },
  ],
  recommendations: ["NÃO COMPARTILHAR"],
} as MarketingReport;
describe("Relatórios de marketing", () => {
  it("limita acesso à direção", () => {
    expect(moduleLevel({ role: "owner" }, "marketing")).toBe("operate");
    expect(moduleLevel({ role: "admin" }, "marketing")).toBe("none");
  });
  it("usa o mês completo, inclusive fevereiro e virada anual", () => {
    expect(previousMonth("2024-03-05")).toEqual({
      period: "2024-02",
      end: "2024-02-29",
      days: 29,
    });
    expect(previousMonth("2026-01-01").period).toBe("2025-12");
  });
  it("omite dados individuais e pagina PDFs extensos", async () => {
    const view = snapshot(data, brand);
    expect(JSON.stringify(view)).not.toContain("NÃO COMPARTILHAR");
    const pdf = await PDFDocument.load(
      await marketingPdf({
        ...view,
        campaigns: Array(65).fill(view.campaigns[0]),
      }),
    );
    expect(pdf.getPageCount()).toBeGreaterThan(3);
  });
  it.runIf(process.env.MARKETING_REPORT_POSTGRES === "1")(
    "impede compartilhamento entre empresas, dupla geração e links vencidos ou revogados",
    async () => {
      const cmd = (...args: string[]) =>
        execFileSync("docker", args, { encoding: "utf8" }).trim();
      const password = randomBytes(24).toString("hex");
      const id = cmd(
        "run",
        "--rm",
        "--pull=never",
        "-d",
        "-e",
        "POSTGRES_PASSWORD=" + password,
        "--tmpfs",
        "/var/lib/postgresql/data",
        "-p",
        "127.0.0.1::5432",
        "postgres:16-alpine",
      );
      try {
        for (let i = 0; i < 90; i++) {
          if (
            cmd(
              "exec",
              id,
              "sh",
              "-c",
              "pg_isready -h 127.0.0.1 -U postgres || true",
            ).includes("accepting connections")
          )
            break;
          await wait(250);
        }
        db = postgres({
          host: "127.0.0.1",
          port: Number(cmd("port", id, "5432/tcp").split(":")[1]),
          user: "postgres",
          database: "postgres",
          password,
        });
        await db.unsafe(
          "create table organization(id text primary key);create table settings_module(organization_id text,module text);insert into organization values ('demo'),('other');insert into settings_module values ('demo','marketing');",
        );
        await db.unsafe(readFileSync("drizzle/0190_marketing.sql", "utf8"));
        await db`insert into marketing_account(organization_id,provider,account_id,name,currency,timezone,synced_at)values('demo','google','123','Exemplo','BRL','America/Sao_Paulo',now())`;
        await db`insert into marketing_schedule values('demo','BRL')`;
        await Promise.all([monthlyReports(), monthlyReports()]);
        expect((await archives("demo", "BRL")).items).toHaveLength(1);
        const key = (await makeReport("demo", 7, "BRL"))!;
        expect(await getSnapshot(key, "other")).toBeNull();
        expect(await getSnapshot(key)).toBeNull();
        expect(await shareReport("other", key, true)).toBeNull();
        const link = (await shareReport("demo", key, true))!;
        expect((await getSnapshot(link))?.name).toEqual(brand.name);
        await db`update marketing_report set expires_at=now() where id=${key}`;
        expect(await getSnapshot(link)).toBeNull();
        const newLink = (await shareReport("demo", key, true))!;
        await shareReport("demo", key, false);
        expect(await getSnapshot(newLink)).toBeNull();
        const last = (await shareReport("demo", key, true))!;
        await db`delete from settings_module`;
        expect(await getSnapshot(last)).toBeNull();
      } finally {
        await db?.end();
        cmd("rm", "-f", id);
      }
    },
    45000,
  );
});
