import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { getSql } from "@/lib/db";
import { businessEvents } from "@/server/agenda/business-events";
import type { UnifiedInput } from "@/server/agenda/unified-types";

const org = randomUUID();
const input: UnifiedInput = {
  org,
  viewer: { organizationId: org, role: "owner" } as UnifiedInput["viewer"],
  team: true,
  memberId: randomUUID(),
  timezone: "America/Sao_Paulo",
  start: new Date("2027-02-28T03:00:00Z"),
  end: new Date("2027-03-01T03:00:00Z"),
  modules: new Set([
    "commerce",
    "agency",
    "shop_orders",
    "gym",
    "petshop",
    "clinic",
    "barber",
    "aesthetics",
    "food",
  ]),
};
it("recusa organização diferente da sessão e intervalos vazios", async () => {
  expect(await businessEvents({ ...input, org: "other" })).toEqual([]);
  expect(await businessEvents({ ...input, end: input.start })).toEqual([]);
});
it.skipIf(process.env.AGENDA_BUSINESS_QA !== "1")(
  "verifica as fontes em Postgres descartável e separa entregas, datas e permissões",
  async () => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    const pg = getSql();
    await pg`insert into organization(id,name,slug,created_at) values(${org},'QA',${org},now())`;
    try {
      const [a] =
        await pg`insert into agency_account(organization_id,name) values(${org},'Teste') returning id`;
      const [p] =
        await pg`insert into agency_project(organization_id,account_id,title) values(${org},${a!.id},'Projeto') returning id`;
      await pg`insert into agency_delivery(organization_id,project_id,title,due_date,state) values
 (${org},${p!.id},'Entrega','2027-02-28','review'),
 (${org},${p!.id},'Já aprovada','2027-02-28','approved'),
 (${org},${p!.id},'Fora do período','2027-03-01','draft')`;
      await pg`insert into agency_contract(organization_id,account_id,title,starts_on,renews_on) values(${org},${a!.id},'Contrato','2026-02-28','2027-02-28')`;
      const entries = await businessEvents(input);
      expect(entries.map((x) => x.name).sort()).toEqual([
        "Contrato",
        "Entrega",
      ]);
      expect(entries.every((x) => x.day === "2027-02-28" && !x.time)).toBe(
        true,
      );
      expect(await businessEvents({ ...input, team: false })).toEqual([]);
      expect(await businessEvents({ ...input, modules: new Set() })).toEqual(
        [],
      );
      const contact = randomUUID();
      await pg`insert into contact(id,organization_id,name,wa_identity,birthday_key) values(${contact},${org},'Aniversariante',${contact},229)`;
      await pg`insert into birthday_settings(organization_id,spec) values(${org},'{"mode":"dashboard","audience":"all"}')`;
      const [plan] =
        await pg`insert into commerce_plan(organization_id,data) values(${org},'{}') returning id`;
      await pg`insert into commerce_contract(organization_id,contact_id,plan_id,state,starts_on,minimum_until,ends_on,body,body_hash,snapshot,accepted_at,evidence)
 values(${org},${contact},${plan!.id},'active','2026-03-01','2027-03-01','2027-03-01','QA','QA','{"name":"Plano"}',now(),'{}'),
 (${org},${contact},${plan!.id},'pending','2027-02-28','2027-02-28','2028-03-01','QA','QA','{"name":"Novo"}',null,null)`;
      const dates = await businessEvents({
        ...input,
        modules: new Set(["commerce"]),
      });
      expect(dates.map((x) => x.status).sort()).toEqual([
        "Aniversário",
        "Fim da vigência",
        "Início previsto · aguarda aceite",
      ]);
      expect(
        (
          await businessEvents({
            ...input,
            viewer: { ...input.viewer, role: "member" },
            modules: new Set(["commerce"]),
          })
        ).map((x) => x.kind),
      ).toEqual(["birthday"]);
      await pg`delete from commerce_contract where organization_id=${org}`;
    } finally {
      await pg`delete from organization where id=${org}`;
    }
  },
);
