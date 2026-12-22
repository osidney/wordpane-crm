import { expect, vi, it, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
vi.mock("@/server/ai/voice-provider", () => ({
  voiceKey: async () => "fake-only",
}));
vi.mock("@/server/ai/team-store", () => ({
  published: async () => ({
    revision: 4,
    config: {
      enabled: true,
      agents: [
        {
          id: "lia",
          role: "Suporte",
          instructions: "Teste",
          name: "Lia",
          enabled: true,
          permissions: ["voice"],
        },
        { id: "off", enabled: true, permissions: [] },
      ],
    },
  }),
}));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
const target = "+15550100102";
const origin = {
  provider: "twilio",
  phone_number: "+15550100103",
  phone_number_id: "phone_test",
};
function remote(destination = target, provider = "twilio") {
  return {
    agent_id: "agent_1",
    conversation_config: {
      tts: { voice_id: "voice_1" },
      agent: {
        prompt: {
          prompt: "Lia\nSuporte\nTeste",
          built_in_tools: {
            transfer_to_number: {
              type: "system",
              params: {
                system_tool_type: "transfer_to_number",
                transfers: [],
                transfer_rules: [
                  {
                    condition: "Suporte",
                    provider_configs: [
                      {
                        type: provider,
                        config: {
                          type: "twilio_warm_conference_transfer",
                          transfer_destination: { type: "phone", destination },
                        },
                      },
                    ],
                  },
                ],
              },
            },
          },
        },
      },
    },
  };
}
it("exige voz, agente correto e destino Twilio permitido, sem aceitar outro provedor", async () => {
  const { inspectPilot } = await import("@/server/ai/voice-readiness");
  const verify = (a: unknown, p: unknown = origin) =>
    inspectPilot(
      a,
      p,
      "agent_1",
      "phone_test",
      target,
      undefined,
      "Lia\nSuporte\nTeste",
    );
  expect(verify(remote()).ready).toBe(true);
  const mismatch = remote();
  mismatch.conversation_config.agent.prompt.prompt = "Outro";
  expect(verify(mismatch)).toMatchObject({ profile: false, ready: false });
  expect(
    inspectPilot(remote(), origin, "agent_1", "phone_test", target).ready,
  ).toBe(false);
  expect(verify(remote("+15550100104")).ready).toBe(false);
  expect(verify(remote(target, "sip_trunk")).ready).toBe(false);
  expect(verify({ ...remote(), agent_id: "outro" }).ready).toBe(false);
  expect(verify(remote(), null).ready).toBe(false);
  expect(verify(null).ready).toBe(false);
});
const id = "8516baac-5954-4084-ba26-d5dd9fa316e5";
const cmd = {
  id,
  attempt: randomUUID(),
  confirmed: true as const,
  specialist: "lia",
  revision: 4,
  teamReady: true as const,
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
  vi.stubEnv(
    "CRM_VOICE_PILOT",
    [id, "phone_test", cmd.destination, target].join(","),
  );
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
    let ready = true;
    vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
      if (options.method === "GET")
        return Response.json(
          url.includes("/agents/") ? (ready ? remote() : {}) : origin,
        );
      return network(url, options);
    });
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
    vi.stubEnv("ELEVENLABS_LOCAL_MOCK", "0");
    vi.stubEnv(
      "CRM_VOICE_PILOT",
      [id, "phone_test", cmd.destination, target].join(","),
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
      await pg.unsafe(
        "create temp table agent_team_version(organization_id text, revision integer, config jsonb);insert into agent_team_version values ('a',4,jsonb_build_object('agents',jsonb_build_array(jsonb_build_object('id','lia','name','Lia'))))",
      );
      await pg.unsafe(
        readFileSync("drizzle/0175_voice_specialist.sql", "utf8"),
      );
      await pg`insert into crm_call_connector values(${id},'a',true,'agent_1')`;
      expect(await requestPilot("b", "u", cmd)).toBe("blocked");
      expect(
        await requestPilot("a", "u", { ...cmd, destination: "+15550100000" }),
      ).toBe("blocked");
      expect(await requestPilot("a", "u", { ...cmd, specialist: "off" })).toBe(
        "stale",
      );
      expect(await requestPilot("a", "u", { ...cmd, revision: 2 })).toBe(
        "stale",
      );
      ready = false;
      expect(await requestPilot("a", "u", cmd)).toBe("notready");
      ready = true;
      expect(network).not.toHaveBeenCalled();
      expect(await requestPilot("a", "u", cmd)).toBe("accepted");
      expect(
        (
          await pg`select specialist_id,specialist_revision from crm_voice_pilot`
        )[0],
      ).toMatchObject({ specialist_id: "lia", specialist_revision: 4 });
      expect(JSON.parse(network.mock.calls[0]![1].body)).toMatchObject({
        agent_id: "agent_1",
        to_number: cmd.destination,
        agent_phone_number_id: "phone_test",
      });
      expect(
        await requestPilot("a", "u", { ...cmd, attempt: randomUUID() }),
      ).toBe("blocked");
      await pg`insert into crm_agent_call values ('a','test_1')`;
      expect(await pilotStatus("a", id)).toMatchObject({
        state: "received",
        lastSpecialist: "Lia",
        lastRevision: 4,
      });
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
      await pg`update crm_voice_pilot set created_at=now()-interval '6 minutes'`;
      vi.stubEnv("CRM_VOICE_PILOT_SIP_ORIGIN", origin.phone_number);
      const agent = remote(target, "sip_trunk");
      agent.conversation_config.agent.prompt.built_in_tools.transfer_to_number.params.transfer_rules[0]!.provider_configs[0]!.config.type =
        "sip_cold_conference_transfer";
      network.mockResolvedValueOnce(
        Response.json({ success: true, conversation_id: "test_sip" }),
      );
      vi.stubGlobal("fetch", async (url: string, opts: RequestInit) => {
        if (opts.method === "GET")
          return Response.json(
            url.includes("/agents/")
              ? agent
              : {
                  ...origin,
                  provider: "sip_trunk",
                  outbound_trunk: { address: "sip.example.invalid" },
                },
          );
        return network(url, opts);
      });
      expect(
        await requestPilot("a", "u", { ...cmd, attempt: randomUUID() }),
      ).toBe("accepted");
      expect(network.mock.calls.at(-1)?.[0]).toBe(
        "https://api.elevenlabs.io/v1/convai/sip-trunk/outbound-call",
      );
      expect(JSON.parse(network.mock.calls.at(-1)?.[1].body)).toEqual({
        agent_id: "agent_1",
        agent_phone_number_id: "phone_test",
        to_number: cmd.destination,
      });
    } finally {
      await pg.end();
      vi.doUnmock("@/lib/db");
    }
  },
);
it("exige origem SIP exata, tronco de saída e transferência SIP no piloto", async () => {
  const { inspectPilot } = await import("@/server/ai/voice-readiness");
  const a = remote(target, "sip_trunk");
  a.conversation_config.agent.prompt.built_in_tools.transfer_to_number.params.transfer_rules[0]!.provider_configs[0]!.config.type =
    "sip_cold_conference_transfer";
  const phone = {
    ...origin,
    provider: "sip_trunk",
    outbound_trunk: { address: "sip.example.invalid" },
  };
  const verify = (p: unknown) =>
    inspectPilot(
      a,
      p,
      "agent_1",
      "phone_test",
      target,
      cmd.destination,
      "Lia\nSuporte\nTeste",
      origin.phone_number,
    );
  expect(verify(phone).ready).toBe(true);
  expect(verify({ ...phone, outbound_trunk: null }).ready).toBe(false);
  expect(verify({ ...phone, phone_number: cmd.destination }).ready).toBe(false);
  expect(verify(origin).ready).toBe(false);
});
