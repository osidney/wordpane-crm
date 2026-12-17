import { randomUUID, createHmac } from "node:crypto";
import { it, expect } from "vitest";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { receiveCall } from "@/server/ai/agent-calls";
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/test");
it.runIf(
  url.hostname === "127.0.0.1" && url.pathname === "/qa_prospect_cadence",
)(
  "cria um único retorno após falha de transferência assinada no banco migrado",
  async () => {
    const sql = getSql(),
      org = randomUUID(),
      user = randomUUID(),
      id = randomUUID(),
      key = randomUUID();
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
    try {
      await sql`insert into "user"(id,name,email) values(${user},'Equipe',${user + "@example.test"})`;
      await sql`insert into member(id,user_id,organization_id,role) values(${user},${user},${org},'owner')`;
      await sql`insert into settings_module(organization_id,module) values(${org},'tasks')`;
      await sql`insert into contact(id,organization_id,name,wa_identity,phone) values(${id},${org},'Teste',${id},'5511987654321')`;
      await sql`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      await sql`insert into crm_call_connector(organization_id,id,agent_id,name,secret,enabled) values (${org},${id},'agent_vendas','Lia',${JSON.stringify(encryptSecret(key))}::text::jsonb,true)`;
      const now = Math.floor(Date.now() / 1000);
      const body = JSON.stringify({
        type: "post_call_transcription",
        event_timestamp: now,
        data: {
          agent_id: "agent_vendas",
          conversation_id: "conv_1",
          metadata: {
            start_time_unix_secs: now - 30,
            call_duration_secs: 30,
            phone_call: {
              direction: "outbound",
              external_number: "+5511987654321",
            },
          },
          analysis: {
            data_collection_results: { transferencia: { value: "falha" } },
          },
          transcript: [
            { role: "user", message: "Atendente", time_in_call_secs: 2 },
          ],
        },
      });
      const signature =
        "t=" +
        now +
        ",v0=" +
        createHmac("sha256", key)
          .update(now + "." + body)
          .digest("hex");
      for (let i = 0; i < 2; i++)
        expect(
          await receiveCall(
            id,
            new Request("http://localhost", {
              method: "POST",
              body,
              headers: { "elevenlabs-signature": signature },
            }),
          ),
        ).toBe(200);
      expect(
        await sql`select assignee_id,status,links from crm_task where organization_id=${org}`,
      ).toMatchObject([
        {
          assignee_id: user,
          status: "open",
          links: [{ kind: "conversation", id }],
        },
      ]);
    } finally {
      await sql`delete from organization where id=${org}`;
      await sql`delete from "user" where id=${user}`;
    }
  },
);
