import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelarDigitacaoUazapi,
  iniciarGravacaoUazapi,
  mostrarEscribiendo,
} from "@/server/whatsapp/escribiendo";
import { replyWithConfiguredVoice } from "@/server/ai/voice-reply";
import { voiceDefaults } from "@/lib/audio/voice-settings";

const { queue, sql, uazRequest, uazCredentials, graphRequest, synthesizeVoice, storedVoice, sendMediaMessage, sendText } =
  vi.hoisted(() => ({
    queue: [] as unknown[][],
    sql: vi.fn(),
    uazRequest: vi.fn(),
    uazCredentials: vi.fn(),
    graphRequest: vi.fn(),
    synthesizeVoice: vi.fn(),
    storedVoice: vi.fn(),
    sendMediaMessage: vi.fn(),
    sendText: vi.fn(),
  }));

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDb: () => ({
    select: () => {
      const query = {
        from: () => query, where: () => query, innerJoin: () => query, orderBy: () => query,
        limit: async () => queue.shift() ?? [],
      };
      return query;
    },
  }),
  getSql: () => sql,
}));

vi.mock("@/server/uazapi/client", () => ({
  uazRequest,
  rawUazId: (id: string) => id.startsWith("uaz:org:") ? id.slice(8) : undefined,
}));
vi.mock("@/server/uazapi/settings", () => ({ uazCredentials }));
vi.mock("@/lib/meta/client", () => ({ graphRequest }));
vi.mock("@/server/whatsapp/credentials", () => ({
  getCredentialsByOrg: async () => ({ phoneNumberId: "meta-instance", token: "fixture" }),
}));
vi.mock("@/lib/crypto", () => ({ decryptSecret: () => "voice-fixture" }));
vi.mock("@/server/branding", () => ({ getBranding: async () => ({ name: "WordPane" }) }));
vi.mock("@/server/inbox/send", () => ({ sendMediaMessage, sendText, SendError: class SendError extends Error {} }));
vi.mock("@/server/ai/voice-provider", () => ({ storedVoice, synthesizeVoice }));
vi.mock("next/server", () => ({ after: (cleanup: () => Promise<void>) => void cleanup() }));

const conv = { id: "conversation", isTest: false, channel: "whatsapp" as const };
const contact = { phone: "5551999991234", identity: "uazacct:second:5551999991234" };
const connection = { baseUrl: "https://fixture.uazapi.com", token: "fixture", connected: true };
const inbound = { waMessageId: "uaz:org:incoming" };
const input = { organizationId: "org", conversationId: conv.id, dispatchId: "dispatch", text: "Confira os planos disponíveis." };

function presenceStates() {
  return uazRequest.mock.calls.filter(([, path]) => path === "/message/presence").map(([, , body]) => body.presence);
}

beforeEach(() => {
  vi.resetAllMocks();
  queue.length = 0;
  sql.mockImplementation((parts: TemplateStringsArray) => parts.join("").includes("select p.name")
    ? Promise.resolve([{ name: "Cliente", incoming: "audio", spoke: false, agent: "Nea" }])
    : Promise.resolve([]));
  uazCredentials.mockResolvedValue(connection);
  uazRequest.mockResolvedValue({});
  storedVoice.mockResolvedValue({ settings: { ...voiceDefaults, mode: "incoming", output: "audio" }, key: "test" });
  sendMediaMessage.mockResolvedValue({ messageId: "audio" });
  sendText.mockResolvedValue({ messageId: "written" });
});

describe("indicador de gravação da IA", () => {
  it("troca de digitando para gravando e encerra uma única vez na mesma conexão", async () => {
    queue.push([inbound], [contact], [contact]);
    await mostrarEscribiendo("org", conv);
    const stop = iniciarGravacaoUazapi("org", conv.id);
    await vi.waitFor(() => expect(presenceStates()).toEqual(["composing", "recording"]));
    await Promise.all([stop(), stop()]);
    expect(presenceStates()).toEqual(["composing", "recording", "paused"]);
    expect(uazCredentials).toHaveBeenCalledWith("org", "second");
    expect(uazRequest.mock.calls[2]?.[2]).toEqual({ number: contact.phone, presence: "recording", delay: 9000 });
  });

  it("impede que uma digitação atrasada substitua a gravação durante ou depois do turno", async () => {
    const markRead = Promise.withResolvers();
    uazRequest.mockImplementationOnce(() => markRead.promise);
    queue.push([inbound], [contact], [contact]);
    const typing = mostrarEscribiendo("org", conv);
    await vi.waitFor(() => expect(uazRequest).toHaveBeenCalledTimes(1));
    const stop = iniciarGravacaoUazapi("org", conv.id);
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording"]));
    await stop();
    markRead.resolve({});
    await typing;
    expect(presenceStates()).toEqual(["recording", "paused"]);
  });

  it("encerra pelo handoff, mesmo com a requisição de presença em trânsito", async () => {
    const request = Promise.withResolvers();
    uazRequest.mockImplementationOnce(() => request.promise);
    queue.push([contact]);
    const stop = iniciarGravacaoUazapi("org", conv.id);
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording"]));
    const handoff = cancelarDigitacaoUazapi("org", conv);
    request.resolve({});
    await Promise.all([handoff, stop()]);
    expect(presenceStates()).toEqual(["recording", "paused"]);
  });

  it("aguarda a pausa em trânsito antes de gravar o próximo áudio da conversa", async () => {
    const pause = Promise.withResolvers();
    uazRequest.mockResolvedValueOnce({}).mockImplementationOnce(() => pause.promise);
    queue.push([contact], [contact]);
    const stopFirst = iniciarGravacaoUazapi("org", conv.id);
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording"]));
    const firstCleanup = stopFirst();
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording", "paused"]));
    const stopSecond = iniciarGravacaoUazapi("org", conv.id);
    try {
      await vi.waitFor(() => expect(uazCredentials).toHaveBeenCalledTimes(2));
      expect(presenceStates()).toEqual(["recording", "paused"]);
    } finally {
      pause.resolve({});
    }
    await firstCleanup;
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording", "paused", "recording"]));
    await stopSecond();
    expect(presenceStates()).toEqual(["recording", "paused", "recording", "paused"]);
  });

  it("usa o número normalizado do envio e ignora uma conexão desconectada", async () => {
    const formatted = { ...contact, phone: "+55 (51) 99999-1234" };
    queue.push([formatted], [contact]);
    const stopConnected = iniciarGravacaoUazapi("org", conv.id);
    await vi.waitFor(() => expect(uazRequest.mock.calls[0]?.[2]).toEqual(
      expect.objectContaining({ number: "5551999991234", presence: "recording" }),
    ));
    await stopConnected();

    uazCredentials.mockResolvedValueOnce({ ...connection, connected: false });
    const stopDisconnected = iniciarGravacaoUazapi("org", conv.id);
    await stopDisconnected();
    expect(presenceStates()).toEqual(["recording", "paused"]);
  });

  it("preserva a digitação via Meta para uma conversa sem Uazapi", async () => {
    uazCredentials.mockResolvedValue(null);
    const metaContact = { ...contact, identity: contact.phone };
    queue.push([metaContact], [inbound], [metaContact]);
    const stop = iniciarGravacaoUazapi("org", conv.id);
    await mostrarEscribiendo("org", conv);
    await stop();
    expect(uazRequest).not.toHaveBeenCalled();
    expect(graphRequest).toHaveBeenCalledWith("meta-instance/messages", expect.objectContaining({
      body: expect.objectContaining({ typing_indicator: { type: "text" } }),
    }));
  });

  it("envia áudio mesmo quando a presença está em trânsito", async () => {
    const request = Promise.withResolvers();
    const synthesis = Promise.withResolvers();
    uazRequest.mockImplementationOnce(() => request.promise);
    synthesizeVoice.mockReturnValue(synthesis.promise);
    queue.push([contact]);
    const reply = replyWithConfiguredVoice({ ...input, beforeSend: async () => {} });
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording"]));
    synthesis.resolve({ data: Buffer.from("audio") });
    try {
      await expect(reply).resolves.toEqual({ messageId: "audio", voiceMessageId: "audio" });
      expect(sendText).not.toHaveBeenCalled();
    } finally {
      request.resolve({});
    }
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording", "paused"]));
  });

  it("envia texto e encerra a presença quando a síntese falha", async () => {
    const synthesis = Promise.withResolvers();
    synthesizeVoice.mockReturnValue(synthesis.promise);
    queue.push([contact]);
    const reply = replyWithConfiguredVoice({ ...input, beforeSend: async () => {} });
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording"]));
    synthesis.reject(new Error("falha na síntese"));
    await expect(reply).resolves.toEqual({ messageId: "written" });
    expect(sendMediaMessage).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(presenceStates()).toEqual(["recording", "paused"]));
  });
});

describe("voz de especialistas", () => {
  it("mantém o nome e a voz do especialista, com cópia por escrito", async () => {
    synthesizeVoice.mockResolvedValue({data:Buffer.from("audio")});
    queue.push([contact]);
    await replyWithConfiguredVoice({...input, specialistName:"Lia", voiceId:"lia-test", speed:0.8, voiceOutput:"both", beforeSend:async()=>{}});
    expect(synthesizeVoice).toHaveBeenCalledWith("voice-fixture",expect.objectContaining({voiceId:"lia-test",speed:0.8}),expect.stringContaining("Sou Lia, assistente virtual"));
    expect(sendMediaMessage).toHaveBeenCalledTimes(1);
    expect(sendText).toHaveBeenCalledTimes(1);
  });
  it("modo só áudio recebido impede apresentação em texto mesmo na empresa sempre ativa", async () => {
    storedVoice.mockResolvedValue({settings:{...voiceDefaults,mode:"always",introduceOnText:true},key:"test"});
    sql.mockImplementation((parts: TemplateStringsArray) => parts.join("").includes("select p.name") ? Promise.resolve([{name:"Cliente",incoming:"text",spoke:false,agent:"Elo"}]) : Promise.resolve([]));
    await replyWithConfiguredVoice({...input,voiceMode:"incoming",beforeSend:async()=>{}});
    expect(synthesizeVoice).not.toHaveBeenCalled();
    expect(sendText).toHaveBeenCalledTimes(1);
  });
  it.each(["empresa","agente"])("respeita voz desativada na configuração de %s",async (source)=>{
    if (source==="empresa")storedVoice.mockResolvedValue({settings:voiceDefaults,key:"test"});
    await replyWithConfiguredVoice({...input,voiceMode:source==="empresa"?"incoming":"off",beforeSend:async()=>{}});
    expect(synthesizeVoice).not.toHaveBeenCalled();
    expect(sendText).toHaveBeenCalledTimes(1);
  });
  it("não duplica a resposta após falha de entrega ambígua", async () => {
    synthesizeVoice.mockResolvedValue({data:Buffer.from("audio")});
    sendMediaMessage.mockRejectedValue(new Error("timeout"));
    queue.push([contact]);
    await expect(replyWithConfiguredVoice({...input,specialistName:"Lia",beforeSend:async()=>{}})).rejects.toThrow("timeout");
    expect(sendText).not.toHaveBeenCalled();
  });
});
