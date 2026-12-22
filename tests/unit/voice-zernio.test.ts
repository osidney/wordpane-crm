import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  forwardTo,
  ownedNumbers,
  enableForward,
} from "@/server/ai/voice-zernio";
import { parseCall } from "@/lib/agent-calls";
const n = "+15550100100",
  id = "line01";
const command = {
  key: "d".repeat(64),
  connector: "8516baac-5954-4084-ba26-d5dd9fa316e5",
  number: n,
  id,
  confirmed: true as const,
};
const line = { _id: id, phoneNumber: n, status: "active" };
const eleven = {
  phone_number: n,
  provider: "sip_trunk",
  assigned_agent: { agent_id: "lia" },
  inbound_trunk: {},
};
const f = vi.fn();
beforeEach(() => {
  vi.stubEnv("CRM_ZERNIO_VOICE", "1");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("ELEVENLABS_LOCAL_MOCK", "0");
  vi.stubGlobal("fetch", f.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("Telefonia Zernio", () => {
  it("preserva o DDI e recusa destinos interpolados", () => {
    expect(forwardTo(n)).toBe(
      "sip:+15550100100@sip.rtc.elevenlabs.io:5061;transport=tls",
    );
    expect(() => forwardTo(n + "@invalid")).toThrow();
  });
  it.each(["WORDPANE_LOCAL_SIMULATOR", "ELEVENLABS_LOCAL_MOCK"])(
    "bloqueia provedores em %s",
    async (key) => {
      vi.stubEnv(key, "1");
      expect(await enableForward("fake", "fake", "lia", command)).toBe(
        "blocked",
      );
      await expect(ownedNumbers("fake")).rejects.toThrow();
      expect(f).not.toHaveBeenCalled();
    },
  );
  it("só retorna linhas ativas e não expõe destinos", async () => {
    f.mockResolvedValueOnce(
      Response.json({
        numbers: [
          line,
          { ...line, _id: "b", status: "released" },
          { ...line, _id: "c", sipTrunkId: "a" },
          { ...line, _id: "d", pstnForwardTo: "secret" },
        ],
      }),
    );
    expect(await ownedNumbers("fake")).toEqual([
      { id, number: n, mode: "Disponível" },
      { id: "c", number: n, mode: "Tronco SIP" },
      { id: "d", number: n, mode: "Rota existente" },
    ]);
  });
  it("protege rota configurada e recusa outro agente", async () => {
    f.mockResolvedValueOnce(
      Response.json({ numbers: [{ ...line, pstnVoiceEnabled: true }] }),
    )
      .mockResolvedValueOnce(Response.json({ numbers: [line] }))
      .mockResolvedValueOnce(Response.json([eleven]));
    expect(await enableForward("fake", "fake", "lia", command)).toBe("stale");
    expect(await enableForward("fake", "fake", "caio", command)).toBe("check");
    expect(f.mock.calls.some(([, init]) => init.method === "POST")).toBe(false);
  });
  it("confirma a rota por releitura independente", async () => {
    f.mockResolvedValueOnce(Response.json({ numbers: [line] }))
      .mockResolvedValueOnce(Response.json([eleven]))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(
        Response.json({
          numbers: [
            { ...line, pstnVoiceEnabled: true, pstnForwardTo: forwardTo(n) },
          ],
        }),
      );
    expect(await enableForward("fake", "fake", "lia", command)).toBe("ok");
    expect(f.mock.calls[2]?.[0]).toMatch(/phone-numbers\/line01\/voice$/);
    expect(JSON.parse(f.mock.calls[2]?.[1].body)).toEqual({
      forwardTo: forwardTo(n),
    });
  });
  it("mantém o resumo de uma ligação SIP para o vínculo por número", () => {
    expect(
      parseCall(
        {
          type: "post_call_transcription",
          event_timestamp: 100,
          data: {
            agent_id: "lia",
            conversation_id: "demo",
            transcript: [{ role: "user", message: "Olá" }],
            metadata: {
              phone_call: {
                type: "sip_trunking",
                external_number: n,
                direction: "inbound",
              },
            },
            analysis: { transcript_summary: "Apresentação" },
          },
        },
        "lia",
      ),
    ).toMatchObject({
      number: n.slice(1),
      direction: "Recebida",
      summary: "Apresentação",
    });
  });
});
it("valida o identificador da conta WhatsApp e encaminha apenas voz, sem gravação", async () => {
  vi.stubEnv("CRM_ZERNIO_VOICE", "1");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("ELEVENLABS_LOCAL_MOCK", "0");
  const cfg = {
    phoneNumberDocId: "doc01",
    phoneNumber: n,
    callingEnabled: false,
    recordingEnabled: false,
  };
  f.mockResolvedValueOnce(
    Response.json({ numbers: [], connected: [{ ...cfg, accountId: "wa01" }] }),
  )
    .mockResolvedValueOnce(Response.json([eleven]))
    .mockResolvedValueOnce(Response.json(cfg))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(
      Response.json({ ...cfg, callingEnabled: true, forwardTo: forwardTo(n) }),
    );
  expect(
    await enableForward("fake", "fake", "lia", { ...command, id: "wa:wa01" }),
  ).toBe("ok");
  expect(f.mock.calls[3]?.[0]).toMatch(
    /phone-numbers\/doc01\/whatsapp\/calling$/,
  );
  expect(JSON.parse(f.mock.calls[3]?.[1].body)).toEqual({
    accountId: "wa01",
    recordingEnabled: false,
    forwardTo: forwardTo(n),
  });
});
