import { it, expect, vi } from "vitest";
import postgres from "postgres";
import { verticalIds, verticalCatalog } from "@/lib/verticals";
import { GET, POST } from "@/app/api/inbox/agent-business/route";
import { context } from "@/server/ai/team-store";
import type { BusinessOption } from "@/lib/business-operation";

const actor = vi.hoisted(() => ({
  organizationId: crypto.randomUUID(),
  userId: crypto.randomUUID(),
  role: "owner",
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionOrNull: async () => actor,
  requireSession: async () => actor,
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/uazapi/settings", () => ({ uazEnabled: () => true }));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));

const url = new URL(
  process.env.BUSINESS_TEST_DB || "postgres://localhost/unused",
);
it.runIf(url.hostname === "127.0.0.1" && url.pathname === "/qa_crm_business")(
  "opera os nove módulos na conversa com uma aprovação por turno",
  async () => {
    const pg = postgres(url.href, { max: 3 });
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const { organizationId: org, userId: user } = actor;
    const id = crypto.randomUUID();
    try {
      await pg`insert into organization(id,name) values(${org},'Empresa teste')`;
      await pg`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.invalid"})`;
      await pg`insert into member(id,user_id,organization_id,role) values(${user},${user},${org},'owner')`;
      await pg`insert into agent_profile(id,organization_id,enabled) values(${id},${org},true)`;
      await pg`insert into contact(wa_identity,id,organization_id,name) values('1234',${id},${org},'Teste')`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      await pg`insert into uazapi_credentials(organization_id,base_url,instance_id,instance_name,token_cipher,token_iv,token_tag,connected) values(${org},'https://example.invalid',${id},'Teste','x','x','x',true)`;
      const c = await context(org, id);
      expect(c?.live).toBe(true);
      const team = {
        enabled: true,
        agents: [
          {
            name: "Lia",
            id: "a",
            role: "Suporte",
            enabled: true,
            tone: "",
            model: "",
            knowledge: "",
            instructions: "",
            cost: 0,
            permissions: [],
            policy: {
              businessModules: verticalIds,
              businessActions: verticalIds,
            },
          },
        ],
        links: [],
        rules: [
          {
            enabled: true,
            id: "r",
            agent: "a",
            priority: 1,
            keywords: "",
            channel: "",
            stage: "",
            funnel: "",
            from: 0,
            until: 24,
          },
        ],
        channels: { [c!.channel]: "copilot" },
      };
      await pg`insert into agent_team_version(organization_id,revision,actor,config)values(${org},1,${user},${JSON.stringify(team)}::text::jsonb)`;
      for (const m of [...verticalIds, "tasks", "proposals"])
        await pg`insert into settings_module(organization_id,module) values(${org},${m}) on conflict do nothing`;
      await pg`insert into agency_account(organization_id,id,name)values(${org},${id},'Conta')`;
      await pg`insert into agency_contact(organization_id,account_id,contact_id,role)values(${org},${id},${id},'main')`;
      await pg`insert into agency_project(organization_id,id,account_id,title)values(${org},${id},${id},'Teste')`;
      await pg`insert into agro_property(organization_id,id,name)values(${org},${id},'Teste')`;
      await pg`insert into agro_property_contact(organization_id,property_id,contact_id)values(${org},${id},${id})`;
      await pg`insert into legal_case(organization_id,creator_id,contact_id,title,practice,source)values(${org},${user},${id},'Caso','Teste','site')`;
      await pg`insert into food_shop(organization_id,id,name,slug)values(${org},${id},'Loja',${id})`;
      await pg`insert into food_order(organization_id,shop_id,contact_id,request_id,source,buyer_name,fulfillment,pay_method,payment_state,state,lines,subtotal,delivery_fee,total,estimate_at)
values(${org},${id},${id},${id},'web','Cliente','pickup','onsite','onsite','new','[]',1,0,1,now())`;
      await pg`insert into petshop_pet(organization_id,id,contact_id,name,species)values(${org},${id},${id},'Pet','Cão')`;
      await pg`insert into petshop_service(organization_id,id,name,price_cents,category,duration_minutes,capacity)values(${org},${id},'Banho',100,'grooming',30,2)`;
      await pg`insert into petshop_booking(organization_id,pet_id,service_id,service_name,price_cents,category,starts_at,ends_at)values(${org},${id},${id},'Banho',100,'grooming',now(),now()+interval '30 minutes')`;
      for (const m of ["clinic", "barber"]) {
        const v = crypto.randomUUID();
        await pg`insert into vertical_professional(organization_id,module,id,name)values(${org},${m},${v},'Joana')`;
        await pg`insert into vertical_service(organization_id,module,id,name,price_cents,duration_minutes)values(${org},${m},${v},'Atendimento',100,30)`;
        await pg`insert into vertical_appointment(organization_id,module,contact_id,service_id,professional_id,price_cents,starts_at,ends_at)values(${org},${m},${id},${v},${v},100,now()+interval '1 day',now()+interval '2 days')`;
      }
      await pg`insert into aesthetics_procedure(organization_id,id,name,duration_minutes,price_cents)values(${org},${id},'Teste',30,100)`;
      await pg`insert into aesthetics_offer(organization_id,id,name,procedure_id,validity_days,price_cents,sessions)values(${org},${id},'Teste',${id},30,100,2)`;
      await pg`insert into aesthetics_package(organization_id,contact_id,offer_id,request_id,procedure_id,procedure_name,name,starts_on,expires_on,price_cents,sessions)values(${org},${id},${id},${id},${id},'Teste','Teste',current_date,current_date+30,100,2)`;
      const path = "http://localhost/api/inbox/agent-business";
      for (const vertical of verticalIds) {
        const turn = crypto.randomUUID();
        await pg`insert into message(id,organization_id,conversation_id,direction,text)values(${turn},${org},${id},'in','Teste')`;
        const result = {
          consultedModules: verticalIds.map((m) => verticalCatalog[m].name),
          action: "none",
          reply: "Teste",
          detail: "",
          summary: "",
        };
        await pg`insert into agent_turn(organization_id,id,revision,conversation_id,message_id,agent,label,mode,reason,state,stage,channel,result)
 values(${org},${turn},1,${id},${turn},'a','Lia','copilot','Teste','pending','',${c!.channel},${JSON.stringify(result)}::text::jsonb)`;
        const res = await GET(
          new Request(path + "?thread=" + id + "&turn=" + turn),
        );
        expect(res.status, vertical).toBe(200);
        const data = await res.json();
        const opt: BusinessOption = data.groups.find(
          (g: { module: string }) => g.module === vertical,
        )?.records[0]?.operation;
        expect(opt, vertical).toBeDefined();
        const apply = (patch = {}) =>
          POST(
            new Request(path, {
              method: "POST",
              body: JSON.stringify({
                turn,
                thread: id,
                token: opt.token,
                text: "Atendimento",
                day: "2035-01-01",
                unitCents: 500,
                confirm: true,
                ...patch,
              }),
            }),
          );
        expect((await apply({ confirm: false })).status).toBe(422);
        expect((await apply({ token: "0".repeat(64) })).status).toBe(409);
        expect((await apply({ thread: "other" })).status).toBe(409);
        if (vertical === "agro") {
          await pg`update agent_team_version set config=jsonb_set(config,'{agents,0,policy,businessActions}','[]') where organization_id=${org}`;
          expect((await apply()).status).toBe(409);
          await pg`update agent_team_version set config=${JSON.stringify(team)}::text::jsonb where organization_id=${org}`;
          expect((await apply({ unitCents: 0 })).status).toBe(422);
          expect((await apply({ day: "2001-01-01" })).status).toBe(422);
          await pg`delete from settings_module where organization_id=${org} and module='agro'`;
          expect((await apply()).status).toBe(409);
          await pg`insert into settings_module(organization_id,module) values(${org},'agro')`;
          actor.organizationId = crypto.randomUUID();
          try {
            expect((await apply()).status).toBe(409);
          } finally {
            actor.organizationId = org;
          }
        }
        const responses = await Promise.all([apply(), apply()]);
        expect(responses.map((r) => r.status).sort(), vertical).toEqual([
          200, 409,
        ]);
      }
      expect(
        await pg`select 1 from agent_turn where organization_id=${org} and state='approved' and result?'businessOperation'`,
      ).toHaveLength(9);
      expect(
        await pg`select 1 from vertical_appointment where organization_id=${org} and status='confirmed'`,
      ).toHaveLength(2);
      expect(
        await pg`select 1 from crm_proposal where organization_id=${org} and agro_property_id=${id} and status='draft'`,
      ).toHaveLength(1);
      expect(
        await pg`select 1 from project_milestone where organization_id=${org} and title='Atendimento'`,
      ).toHaveLength(1);
      expect(
        await pg`select 1 from legal_update where organization_id=${org} and not shared`,
      ).toHaveLength(1);
      expect(
        await pg`select 1 from agency_project where organization_id=${org} and title='Atendimento'`,
      ).toHaveLength(1);
      expect(
        await pg`select 1 from petshop_booking where organization_id=${org} and status='received'`,
      ).toHaveLength(1);
      expect(
        await pg`select 1 from food_order where organization_id=${org} and state='preparing'`,
      ).toHaveLength(1);
      expect(
        await pg`select 1 from crm_task where organization_id=${org} and title like 'Retorno de estética%'`,
      ).toHaveLength(1);
      expect(
        await pg`select 1 from message where organization_id=${org} and direction='out'`,
      ).toHaveLength(0);
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${user}`;
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
  40000,
);
