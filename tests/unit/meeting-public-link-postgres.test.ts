import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/public/sales/[token]/route";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { computeAvailability } from "@/server/agenda/availability";
import { createSessionBooking } from "@/server/agenda/service";
import { upsertSettings } from "@/server/agenda/settings";
import { shareToken } from "@/server/sales/shares";

vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/server/agenda/connectors/google", () => ({
  listGoogleBusy: async () => { throw Error("Google indisponível"); },
}));
vi.mock("@/lib/env", () => ({ getEnv: () => ({
  APP_BASE_URL: "https://local.invalid",
  ENCRYPTION_KEY: Buffer.alloc(32, 4).toString("base64"),
}) }));

const dbUrl = process.env.AGENT_TEST_DB;
it.skipIf(!dbUrl)("o convite do agente só abre e reserva na Agenda ativa e no conector de emissão", async () => {
  if (!dbUrl || new URL(dbUrl).hostname !== "127.0.0.1") throw Error("Somente banco local");
  const pg = postgres(dbUrl, { max: 2, ...PG_CONNECTION_OPTIONS });
  const globals = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
  globals.__wordpanecrmSql = pg;
  const org = crypto.randomUUID(), other = crypto.randomUUID(), id = crypto.randomUUID();
  const share = crypto.randomUUID(), token = shareToken(share);
  const ctx = { params: Promise.resolve({ token }) };
  const origin = "https://local.invalid";
  const url = origin + "/api/public/sales/" + token;
  const get = () => GET(new Request(url), ctx);
  const post = (slot: string) => POST(new Request(url, {
    method: "POST", headers: { origin }, body: new URLSearchParams({ slot }),
  }), ctx);
  const native = 'agent:{"bookingConnector":"enlace-fijo"}';
  try {
    vi.stubEnv("AGENDA", "on");
    vi.stubEnv("APP_BASE_URL", origin);
    await pg`insert into organization(id,name) values(${org},'Empresa'),(${other},'Outra')`;
    await pg`insert into settings_module(organization_id,module) values(${other},'calendar')`;
    await pg`insert into contact(wa_identity,id,organization_id,name) values('1234',${id},${org},'Cliente')`;
    await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
    await pg`insert into pipeline_stage(id,organization_id,name,position) values(${id},${org},'Entrada',1)`;
    await pg`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${id})`;
    await pg`insert into sales_share(id,organization_id,lead_id,conversation_id,kind,title,details,expires_at)
      values(${share},${org},${id},${id},'booking','Reunião',${native},now()+interval '24 hours')`;
    const slot = (await computeAvailability(org))[0]!.startUtc;
    const blocked = async (reason: string) => {
      expect((await get()).status, "GET · " + reason).toBe(410);
      expect((await post(slot)).status, "POST · " + reason).toBe(410);
    };
    await blocked("módulo ativo somente em outra empresa");
    await pg`insert into settings_module(organization_id,module) values(${org},'calendar')`;
    expect((await get()).status).toBe(200);
    vi.stubEnv("AGENDA", "off");
    await blocked("Agenda desligada na instância");
    vi.stubEnv("AGENDA", "on");
    await pg`update sales_share set expires_at=now()-interval '1 minute' where organization_id=${org} and id=${share}`;
    await blocked("convite vencido");
    await pg`update sales_share set expires_at=now()+interval '24 hours' where organization_id=${org} and id=${share}`;
    for (const details of ["", "agent:{}", 'agent:{"bookingConnector":"google"}', "agent:{",
      'agent:{"bookingConnector":"enlace-fijo","hostMemberId":"removido"}']) {
      await pg`update sales_share set details=${details} where organization_id=${org} and id=${share}`;
      await blocked("convite incompatível " + details);
    }
    await pg`update sales_share set details=${native} where organization_id=${org} and id=${share}`;
    await upsertSettings(org, { connector: "google" });
    await blocked("mudança de conector após a emissão");
    await pg`update sales_share set details='agent:{}' where organization_id=${org} and id=${share}`;
    for (const response of [await get(), await post(slot)]) {
      expect(response.status).toBe(503);
      expect(await response.text()).toContain("Agenda temporariamente indisponível");
    }
    await pg`update sales_share set details=${native} where organization_id=${org} and id=${share}`;
    await expect(createSessionBooking({
      organizationId: org, conversationId: id, source: "ai", startUtc: slot,
      requireOffer: false, expectedConnector: "enlace-fijo",
    })).rejects.toMatchObject({ code: "not_found" });
    await upsertSettings(org, { connector: "enlace-fijo" });
    await pg`update conversation set is_test=true where organization_id=${org} and id=${id}`;
    await blocked("conversa de laboratório");
    await pg`update conversation set is_test=false where organization_id=${org} and id=${id}`;
    expect(await pg`select id from booking where organization_id=${org}`).toHaveLength(0);
    expect((await post(slot)).status).toBe(303);
    const rows = await pg`select connector,source from booking where organization_id=${org}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ connector: "enlace-fijo", source: "ai" });
    await upsertSettings(org, { connector: "google" });
    const receipt = await (await get()).text();
    expect(receipt).toContain("Reunião confirmada");
    expect(receipt).not.toContain("O link da reunião aparecerá");
    expect((await post(slot)).status).toBe(410);
  } finally {
    vi.unstubAllEnvs();
    await pg`delete from organization where id in (${org},${other})`;
    await pg.end();
    delete globals.__wordpanecrmSql;
  }
});
