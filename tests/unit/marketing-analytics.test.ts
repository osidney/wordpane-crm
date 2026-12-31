import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";
import {
  buildReport,
  type Deal,
  type MediaRow,
} from "@/server/marketing/analytics/report";
import {
  getMarketing,
  getMarketingOrigin,
  analyzeMarketing,
} from "@/server/marketing/analytics";
import { chatJson } from "@/lib/ai";
import { drizzle } from "drizzle-orm/postgres-js";
import { nativeSubmission } from "@/server/forms/studio";
import { readSubmission } from "@/server/forms/payload";
import { saveFormSubmission } from "@/server/forms/intake";
import type { Design } from "@/lib/form-studio";
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/auth/session",()=>({getSessionOrNull:async()=>({organizationId:"org",role:"owner",userId:"u"})}));
vi.mock("@/lib/db", async () => ({
  schema: await import("@/lib/db/schema"),
  getSql: () => db,
}));
vi.mock("@/lib/crypto", () => ({ encryptSecret: () => ({ mock: true }) }));
it("só permite comparar com dados completos dos dois períodos", () => {
  expect(report([], [row]).comparable).toBe(false);
  expect(
    report(
      [],
      ["10-29", "10-30", "10-31", "11-01", "11-02", "11-03"].map((day) => ({
        ...row,
        day: "2026-" + day,
      })),
    ).comparable,
  ).toBe(true);
});
const origin = {
  utm_source: "google",
  utm_campaign: "42",
  utm_content: "54",
  gbraid: "abc",
  wbraid: "def",
};
async function submissions() {
  const k1 = crypto.randomUUID(),
    k2 = crypto.randomUUID();
  const design = {
    fields: [
      { id: k1, label: "Nome", target: "name", kind: "name", required: true },
      {
        id: k2,
        label: "Email",
        target: "email",
        kind: "email",
        required: true,
      },
    ],
  } as Design;
  const req = (body: object) =>
    new Request("https://example.invalid", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  return [
    await nativeSubmission(
      req({ [k1]: "Teste", [k2]: "novo@example.invalid", ...origin }),
      design,
    ),
    await readSubmission(
      req({
        name: "Outro",
        email: "externo@example.invalid",
        page_url: "https://example.invalid/?" + new URLSearchParams(origin),
      }),
      {},
    ),
  ];
}
it("extrai UTMs e IDs do formulário nativo e da URL de integração", async () => {
  for (const sub of await submissions())
    expect(sub.origin).toMatchObject(origin);
});
vi.mock("@/lib/ai", () => ({
  chatJson: vi.fn(async () => ({
    ok: true,
    data: {
      summary: "Revisar",
      assessments: [
        {
          index: 0,
          quality: "Alta intenção",
          reason: "",
          objection: "",
          nextAction: "",
        },
      ],
    },
  })),
}));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
const row: MediaRow = {
  provider: "meta",
  account_id: "1",
  day: "2026-11-01",
  campaign_id: "33",
  campaign_name: "Site",
  ad_id: "123",
  ad_name: "A",
  status: "active",
  creative_url: "javascript:alert(1)",
  preview_url: null,
  spend: 48.25,
  impressions: 200,
  clicks: 20,
};
const lead: Deal = {
  id: "l",
  name: "Contato",
  contact_id: "c",
  day: row.day,
  ad_origin: null,
  source_id: "123",
  conversation_id: "v",
  conversations: 1,
  won: true,
  qualified: false,
  amount: 200,
  paid: 20,
  proposals: 1,
};
function report(ds: Deal[], rows = [row]) {
  return buildReport(rows, ds, row.day, "2026-11-03", "BRL");
}
it("distingue filtro vazio de investimento zero na visão geral e na prévia de Marketing", async () => {
  const { Marketing } = await import("@/components/marketing");
  function render(section: string, rows: MediaRow[]) {
    return renderToStaticMarkup(createElement(Marketing, {
      accounts: [{
        provider: "meta", name: "Conta", id: "1", currency: "BRL",
        timezone: "America/Sao_Paulo", syncedAt: null, error: null,
      }],
      owner: true, reports: "Histórico preservado", days: 7, section,
      data: report([], rows),
    }));
  }
  for (const section of ["overview", "reports"]) {
    for (const rows of [[], [{ ...row, day: "2026-10-31" }]]) {
      const html = render(section, rows);
      expect(html.match(/Sem dados de anúncios/g)).toHaveLength(1);
      expect(html).toContain("Ver contas");
      expect(html).not.toMatch(/R\$\s*0|Resumo executivo/);
      if (section === "reports") expect(html).toContain("Histórico preservado");
    }
    const zero = render(section, [{ ...row, spend: 0, clicks: 0, impressions: 0 }]);
    expect(zero).not.toContain("Sem dados de anúncios");
    expect(zero).toMatch(/R\$\s*0/);
  }
});
it("mede coortes e períodos anteriores sem contar várias vezes o mesmo contato", () => {
  const previous = "2026-10-31";
  const r = report(
    [lead, { ...lead, day: previous }],
    [row, { ...row, day: previous }, { ...row, day: "2026-11-02" }],
  );
  expect(r.totals).toMatchObject({
    spend: 96.5,
    leads: 1,
    qualified: 1,
    sales: 1,
    paid: 20,
    revenue: 200,
  });
  expect(r.previous.spend).toBe(48.25);
  expect(r.campaigns[0]?.ads[0]?.creativeUrl).toBeNull();
  expect(r.daily[2]?.sales).toBe(0);
});
it("não confunde nomes, IDs ambíguos ou um identificador de clique sem campanha com a origem", () => {
  for (const ad_origin of [
    { gclid: "33" },
    { utm_source: "meta", utm_campaign: "Site" },
    { utm_content: "123" },
    { utm_source: "google", utm_campaign: "33" },
  ] as Record<string, string>[]) {
    expect(
      report([{ ...lead, ad_origin, source_id: null }]).unattributedSales,
    ).toBe(1);
  }
  expect(report([lead], [row, { ...row, account_id: "2" }]).unattributed).toBe(
    1,
  );
});
it("distingue atribuição por campanha da atribuição por anúncio", () => {
  const r = report([
    {
      ...lead,
      source_id: null,
      ad_origin: { utm_source: "instagram", utm_campaign: "33" },
    },
  ]);
  expect(r.totals.sales).toBe(1);
  expect(r.campaigns[0]?.ads[0]?.sales).toBe(0);
});
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { expect, it } from "vitest";
let db: ReturnType<typeof postgres>;
it.runIf(process.env.MARKETING_ANALYTICS_POSTGRES === "1")(
  "valida atribuição, isolamento e análise no Postgres local isolado",
  async () => {
    const docker = (...args: string[]) =>
      execFileSync("docker", args, {
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      }).trim();
    const schema = docker(
      "exec",
      "wordpane-crm-local-postgres-1",
      "pg_dump",
      "-U",
      "postgres",
      "--schema-only",
      "--no-owner",
      "--no-privileges",
      "wordpane",
    );
    const password = randomBytes(32).toString("hex");
    const id = docker(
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
      for (let n = 0; n < 50; n++) {
        if (
          docker(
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
      execFileSync(
        "docker",
        [
          "exec",
          "-i",
          id,
          "psql",
          "-q",
          "-v",
          "ON_ERROR_STOP=1",
          "-U",
          "postgres",
        ],
        {
          input:
            schema.replace("'search_path', ''", "'search_path', 'public'") +
            "\n",
        },
      );
      const port = Number(docker("port", id, "5432/tcp").split(":")[1]);
      expect(port).toBeGreaterThan(0);
      db = postgres({
        host: "127.0.0.1",
        port,
        user: "postgres",
        database: "postgres",
        password,
      });
      await db`insert into organization(id,name) values ('org','Demo'),('other','Outra')`;
      await db`insert into "user"(id,email,name) values ('u','pwa@example.invalid','PWA')`;
      await db`insert into member(id,organization_id,user_id,role) values ('m','org','u','owner')`;
      await db`insert into "session"(id,token,user_id,active_organization_id,expires_at) values ('s','fake','u','org',now()+interval '1 day')`;
      await db`insert into contact(id,organization_id,wa_identity,name) values ('p','org','5511000000000','Teste')`;
      if (!(await db`select to_regclass('marketing_daily') t`)[0]?.t)
        await db.unsafe(readFileSync("drizzle/0190_marketing.sql", "utf8"));
      await db.unsafe(readFileSync("drizzle/0233_paid_dimensions.sql","utf8"));
      await db`insert into settings_module(organization_id,module) values ('org','marketing') on conflict do nothing`;
      await db`insert into conversation(id,organization_id,contact_id) values('v','org','p')`;
      await db`insert into message(id,organization_id,conversation_id,direction,text) values('msg','org','v','in','Olá! 5511999990000 xxx@wordpane.invalid')`;
      await db`insert into pipeline_stage(id,organization_id,name,position,kind) values('s','org','Ganho',1,'won')`;
      await db`insert into lead(id,organization_id,contact_id,stage_id,created_at,amount_cents,currency,ad_origin) values('lead','org','p','s','2026-11-02 02:30:00',100000,'BRL','{"utm_source":"google","utm_campaign":"42","utm_content":"54"}')`;
      await db`insert into marketing_account(organization_id,provider,account_id,name,currency,timezone) values('org','google','91','Principal','BRL','America/Sao_Paulo')`;
      await db`insert into marketing_daily(organization_id,provider,account_id,day,campaign_id,campaign_name,ad_id,ad_name,spend,impressions,clicks)values('org','google','91','2026-11-01','42','Campanha','54','Anúncio',50,500,60)`;
      const {paidJourney,adsDiagnostics}=await import("@/server/marketing/paid-journey")
      const journey=await paidJourney("p")
      expect(journey?.origin).toMatchObject({kind:"ad",detail:"Campanha · Anúncio"})
      expect(journey?.events.map(e=>e.title)).toContain("Primeira mensagem recebida")
      expect(JSON.stringify(journey)).not.toContain("xxx@wordpane.invalid")
      expect((await adsDiagnostics()).counts.failed).toBe(1)
      const result = await getMarketing("org", 1, "google", "91", "2026-11-01");
      expect(result.totals).toMatchObject({
        revenue: 1000,
        paid: 0,
        leads: 1,
        clicks: 60,
      });
      expect(await getMarketingOrigin("other", "p")).toBeNull();
      expect(await getMarketingOrigin("org", "p")).toEqual({
        provider: "google",
        campaign: "Campanha",
        ad: "Anúncio",
      });
      vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
      const answer = await analyzeMarketing(
        "org",
        1,
        "BRL",
        "Resultados?",
        "google",
        "91",
        "2026-11-01",
      );
      expect(answer.leads[0]?.quality).toBe("Alta intenção");
      expect(JSON.stringify(vi.mocked(chatJson).mock.calls)).not.toMatch(
        /5511999990000|xxx@wordpane/,
      );
      await db`update conversation set crm_confidential=true`;
      expect(await paidJourney("p")).toBeNull();
      expect(
        (await getMarketing("org", 1, "google", "91", "2026-11-01")).totals
          .leads,
      ).toBe(0);
      const pg = drizzle(db,{schema:await import("@/lib/db/schema")});
      await db`insert into pipeline_stage(id,organization_id,name,position,kind) values('new','org','Novo',2,'open')`;
      const hook = {
        name: "Origem",
        minutes: 15,
        organizationId: "org",
        ownerId: "m",
      } as Parameters<typeof saveFormSubmission>[1];
      for (const sub of await submissions()) {
        const leadId = await pg.transaction((tx) =>
          saveFormSubmission(tx, hook, sub, new Date()),
        );
        const [saved] =
          await db`select ad_origin,contact_id from lead where id=${leadId}`;
        expect(saved?.ad_origin).toMatchObject(origin);
        expect(
          await getMarketingOrigin("org", saved!.contact_id),
        ).toMatchObject({ ad: "Anúncio" });
      }
      // A seleção de conversões e a jornada devem ultrapassar a amostra visual.
      await db`insert into marketing_daily(organization_id,provider,account_id,day,campaign_id,campaign_name,ad_id,ad_name,spend,impressions,clicks)
        values('org','google','91',(now() at time zone 'America/Sao_Paulo')::date,'999','Lote','ad999','Teste',250,600,275)`;
      await db`insert into contact(id,organization_id,wa_identity,name)
        select 'ct'||n,'org','551199'||lpad(n::text,7,'0'),'Lote '||n from generate_series(1,275) n`;
      await db`insert into lead(id,organization_id,contact_id,stage_id,created_at,ad_origin)
        select 'ld'||n,'org','ct'||n,'new',now() at time zone 'UTC','{"utm_source":"google","utm_campaign":"999","utm_content":"ad999"}'::jsonb
        from generate_series(1,275) n`;
      const {journeyPage}=await import("@/server/marketing/paid-journey")
      const last=await journeyPage({days:7,currency:"BRL",provider:"google",account:"91"},"Lote",27)
      expect(last.total).toBe(275)
      expect(last.items).toHaveLength(5)
      const {candidates}=await import("@/server/marketing/conversions")
      const events=await candidates("org","BRL",7,"google","91")
      expect(events.filter(e=>e.campaign==="Lote"&&e.event==="Lead")).toHaveLength(275)
    } finally {
      vi.unstubAllEnvs();
      try {
        await db?.end({ timeout: 1 });
      } finally {
        docker("rm", "-f", id);
      }
    }
  },
  120000,
);

import {providers,sourceProvider} from "@/lib/marketing";
it.each(providers)("atribui IDs iguais sem misturar redes %s",provider=>{
 const data=report([{...lead,source_id:null,ad_origin:{utm_source:provider+"ads",utm_campaign:"33",utm_content:"123"}}],providers.map(p=>({...row,provider:p})));
 expect(data.leads[0]?.provider).toBe(provider);
 expect(data.totals.sales).toBe(1);
 expect(data.campaigns.filter(c=>c.sales).map(c=>c.provider)).toEqual([provider]);
});
it("recusa origem contraditória e ID ambíguo entre contas",()=>{
 const x={...row,provider:"x" as const};
 const fromX={...lead,source_id:null,ad_origin:{utm_source:"twitter",utm_campaign:"33",utm_content:"123"}};
 expect(report([fromX],[x,{...x,account_id:"2"}]).unattributed).toBe(1);
 expect(report([{...fromX,source_id:"123"}],[row,x]).unattributed).toBe(1);
 expect(report([{...fromX,ad_origin:{...fromX.ad_origin,gclid:"click"}}],[x]).unattributed).toBe(1);
 expect(sourceProvider("bing")).toBe("microsoft");
 expect(sourceProvider("ChatGPT")).toBe("openai");
});
