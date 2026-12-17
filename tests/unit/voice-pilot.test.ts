import { expect, vi, it, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
vi.mock("@/server/ai/voice-provider", () => ({
  voiceKey: async () => "fake-only",
}));
const id = "8516baac-5954-4084-ba26-d5dd9fa316e5";
const cmd = {
  id,
  attempt: randomUUID(),
  confirmed: true as const,
  destination: "+15550100101",
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("ignora destino arbitrário e bloqueia ligação no simulador", async () => {
  const { pilotCommand, pilotConfig } = await import("@/server/ai/voice-pilot");
  expect(pilotCommand.safeParse({ ...cmd, confirmed: false }).success).toBe(
    false,
  );
  expect(pilotCommand.safeParse({ ...cmd, from: "other" }).success).toBe(false);
  vi.stubEnv("CRM_VOICE_PILOT", [id, "phone_test", cmd.destination].join(","));
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect(pilotConfig(id)).toBeNull();
});
it.runIf(process.env.CALLS_TEST_PORT)(
  "reserva uma única vez, reconcilia transcrição e não repete após timeout",
  async () => {
    const pg = (await import("postgres")).default(
      "postgres://postgres@127.0.0.1:" +
        Number(process.env.CALLS_TEST_PORT) +
        "/postgres",
      { max: 1, onnotice: () => {} },
    );
    const network = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ success: true, conversation_id: "test_1" }),
      )
      .mockRejectedValueOnce(Error("timeout"))
      .mockResolvedValueOnce(new Response("", { status: 403 }));
    vi.stubGlobal("fetch", network);
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
    vi.stubEnv("ELEVENLABS_LOCAL_MOCK", "0");
    vi.stubEnv(
      "CRM_VOICE_PILOT",
      [id, "phone_test", cmd.destination].join(","),
    );
    vi.resetModules();
    vi.doMock("@/lib/db", () => ({ getSql: () => pg }));
    try {
      const { requestPilot, pilotStatus } =
        await import("@/server/ai/voice-pilot");
      await pg.unsafe(
        "create temp table organization(id text primary key);create temp table crm_call_connector(id uuid primary key,organization_id text,enabled boolean,agent_id text);create temp table crm_agent_call(organization_id text,remote_id text);insert into organization values ('a'),('b');",
      );
      await pg.unsafe(
        readFileSync("drizzle/0172_voice_pilot.sql", "utf8").replace(
          "CREATE TABLE",
          "CREATE TEMP TABLE",
        ),
      );
      await pg`insert into crm_call_connector values(${id},'a',true,'agent_1')`;
      expect(await requestPilot("b", "u", cmd)).toBe("blocked");
      expect(
        await requestPilot("a", "u", { ...cmd, destination: "+15550100000" }),
      ).toBe("blocked");
      expect(network).not.toHaveBeenCalled();
      expect(await requestPilot("a", "u", cmd)).toBe("accepted");
      expect(JSON.parse(network.mock.calls[0]![1].body)).toMatchObject({
        agent_id: "agent_1",
        to_number: cmd.destination,
        agent_phone_number_id: "phone_test",
      });
      expect(
        await requestPilot("a", "u", { ...cmd, attempt: randomUUID() }),
      ).toBe("blocked");
      await pg`insert into crm_agent_call values ('a','test_1')`;
      expect((await pilotStatus("a", id))?.state).toBe("received");
      await pg`update crm_voice_pilot set created_at=now()-interval '6 minutes'`;
      expect(await requestPilot("a", "u", cmd)).toBe("blocked");
      expect(
        await requestPilot("a", "u", { ...cmd, attempt: randomUUID() }),
      ).toBe("unknown");
      expect(network).toHaveBeenCalledTimes(2);
      await pg`update crm_voice_pilot set created_at=now()-interval '6 minutes'`;
      expect(
        await requestPilot("a", "u", { ...cmd, attempt: randomUUID() }),
      ).toBe("rejected");
    } finally {
      await pg.end();
      vi.doUnmock("@/lib/db");
    }
  },
);
