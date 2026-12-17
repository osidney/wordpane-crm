import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import { callCommand, validCallSignature, parseCall } from "@/lib/agent-calls";
const sample = {
  type: "post_call_transcription",
  event_timestamp: 1770000000,
  data: {
    agent_id: "agent_vendas",
    conversation_id: "conv_1",
    metadata: {
      start_time_unix_secs: 1769999990,
      call_duration_secs: 10,
      phone_call: { direction: "outbound", external_number: "+5551999991234" },
    },
    analysis: {
      transcript_summary: "Retornar amanhã.",
      data_collection_results: {
        objecoes: { value: "Preço" },
        interesse: { value: "Site" },
      },
    },
    transcript: [
      { role: "agent", message: "Olá", time_in_call_secs: 0 },
      { role: "user", message: "Quanto custa?", time_in_call_secs: 2 },
      { role: "agent", message: null, time_in_call_secs: 4 },
    ],
  },
};
const secret = "segredo-de-teste-local";
const bytes = Buffer.from(JSON.stringify(sample));
function sign(b: Buffer, t = 1770000000) {
  return (
    "t=" +
    t +
    ",v0=" +
    createHmac("sha256", secret)
      .update(t + ".")
      .update(b)
      .digest("hex")
  );
}
describe("ElevenLabs após a chamada", () => {
  it("exige assinatura do corpo exato, sem timestamp ambíguo, antigo ou futuro", () => {
    const sig = sign(bytes),
      now = 1770000000000;
    expect(validCallSignature(bytes, sig, secret, now)).toBe(true);
    expect(validCallSignature(bytes, sig, secret + "!", now)).toBe(false);
    expect(
      validCallSignature(
        Buffer.concat([bytes, Buffer.from(" ")]),
        sig,
        secret,
        now,
      ),
    ).toBe(false);
    for (const drift of [-1801, 1801])
      expect(validCallSignature(bytes, sig, secret, now + drift * 1000)).toBe(
        false,
      );
    expect(validCallSignature(bytes, sig + ",t=1770000000", secret, now)).toBe(
      false,
    );
    expect(validCallSignature(bytes, "t=1770000000,v0=xyz", secret, now)).toBe(
      false,
    );
  });
  it("preserva falantes, horários e insights sem inventar dados ausentes", () => {
    expect(parseCall(sample, "agent_vendas")).toMatchObject({
      started: 1769999990,
      interest: "Site",
      number: "5551999991234",
      objections: "Preço",
      next: "",
      lines: [
        { time: 0, speaker: "Agente", text: "Olá" },
        { time: 2, speaker: "Cliente", text: "Quanto custa?" },
      ],
    });
    expect(
      parseCall(
        { ...sample, data: { ...sample.data, metadata: null, analysis: null } },
        "agent_vendas",
      ),
    ).toMatchObject({ number: null, interest: "", objections: "" });
  });
  it("recusa agente incorreto, outro evento ou entrada inválida", () => {
    expect(parseCall(sample, "agent_outro")).toBeNull();
    expect(
      parseCall({ ...sample, type: "post_call_audio" }, "agent_vendas"),
    ).toBeNull();
    expect(
      callCommand.safeParse({ op: "create", name: "A", agent: "" }).success,
    ).toBe(false);
    expect(
      callCommand.safeParse({
        op: "create",
        name: "A",
        agent: "abc",
        enabled: true,
      }),
    ).toMatchObject({ data: { op: "create", name: "A", agent: "abc" } });
  });
});
// Use somente com um PostgreSQL descartável local. As tabelas são temporárias na sessão.
it.runIf(process.env.CALLS_TEST_PORT)(
  "integração PostgreSQL com webhook, escopo, repetição e vínculo único",
  async () => {
    const port = Number(process.env.CALLS_TEST_PORT);
    expect(port).toBeGreaterThan(1024);
    vi.stubEnv(
      "DATABASE_URL",
      "postgres://postgres@127.0.0.1:" + port + "/postgres",
    );
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "teste-local");
    vi.stubEnv("BETTER_AUTH_SECRET", "somente-teste-local");
    vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
    const { getSql } = await import("@/lib/db");
    const { encryptSecret } = await import("@/lib/crypto");
    const { receiveCall, recentCalls, callTaskDraft } =
      await import("@/server/ai/agent-calls");
    const sql = getSql();
    const id = "8516baac-5954-4084-ba26-d5dd9fa316e5";
    const send = (event = sample) => {
      const body = JSON.stringify(event);
      return receiveCall(
        id,
        new Request("http://localhost", {
          method: "POST",
          body,
          headers: {
            "elevenlabs-signature": sign(
              Buffer.from(body),
              Math.floor(Date.now() / 1000),
            ),
          },
        }),
      );
    };
    try {
      await sql.unsafe(`create temporary table organization(id text primary key); create temporary table conversation(id text primary key,organization_id text,contact_id text,is_test boolean);create temporary table contact(id text,organization_id text,phone text,archived_at timestamp,channel text,wa_identity text);
insert into organization values ('a'), ('b');
insert into contact values ('p','a','+55 (51) 99999-1234',null,'whatsapp','123'),('q','b','5551999991234',null,'whatsapp','123');
insert into conversation values ('chat','a','p',false),('sandbox','a','p',true),('other','b','q',false);`);
      await sql.unsafe(
        readFileSync("drizzle/0170_agent_calls.sql", "utf8").replaceAll(
          "CREATE TABLE",
          "CREATE TEMP TABLE",
        ),
      );
      await sql`insert into crm_call_connector(organization_id,id,agent_id,name,secret) values ('a',${id},'agent_vendas','Lia',${JSON.stringify(encryptSecret(secret))}::text::jsonb)`;
      expect(await send()).toBe(404);
      await sql`update crm_call_connector set enabled=true`;
      expect(await send()).toBe(200);
      expect(await send()).toBe(200);
      expect(await recentCalls("a", "chat")).toMatchObject([
        { name: "Lia", summary: "Retornar amanhã." },
      ]);
      expect(await callTaskDraft("a", "chat", "conv_1")).toMatchObject({
        title: "Acompanhar ligação com o cliente",
        description: expect.stringContaining("Retornar amanhã."),
      });
      expect(await callTaskDraft("b", "chat", "conv_1")).toBeNull();
      expect(await callTaskDraft("a", "sandbox", "conv_1")).toBeNull();
      expect(await recentCalls("b", "chat")).toEqual([]);
      expect(await recentCalls("a", "sandbox")).toEqual([]);
      expect(
        JSON.stringify(await sql`select content from crm_agent_call`),
      ).not.toContain("Retornar");
      await sql`insert into conversation values ('duplicate','a','p',false)`;
      expect(
        await send({
          ...sample,
          data: { ...sample.data, conversation_id: "conv_2" },
        }),
      ).toBe(200);
      expect(await callTaskDraft("a", "chat", "conv_2")).toBeNull();
      expect(await recentCalls("a", null)).toMatchObject([
        { remoteId: "conv_2" },
      ]);
    } finally {
      await sql.end();
      vi.unstubAllEnvs();
    }
  },
);

it("prepara só um rascunho limitado, sem incluir telefone nem transcrição", async () => {
  const { draftFromCall } = await import("@/server/ai/agent-calls");
  const call = parseCall(sample, "agent_vendas")!;
  const draft = draftFromCall({ ...call, next: " Enviar\n proposta " });
  expect(draft?.title).toBe("Enviar proposta");
  expect(draft?.description).toContain("Retornar amanhã.");
  expect(draft?.description).not.toContain("Quanto custa?");
  expect(draft?.description).not.toContain("5551999991234");
  expect(draftFromCall({ next: "", summary: "  " })).toBeNull();
  const long = draftFromCall({
    next: "🚀".repeat(200),
    summary: "a".repeat(20000),
  });
  expect(long!.title.length).toBeLessThanOrEqual(250);
  expect(long!.description.length).toBeLessThanOrEqual(16000);
});
