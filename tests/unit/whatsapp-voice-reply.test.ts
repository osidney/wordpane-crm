import { describe, expect, it } from "vitest";
import { voiceDefaults } from "@/lib/audio/voice-settings";
import { planSpokenReply } from "@/lib/audio/reply-speech";

const request = {
  settings: { ...voiceDefaults, mode: "incoming" as const, voiceId: "demo" },
  incomingAudio: true,
  spokeBefore: false,
  agent: "Nea",
  name: "Sidney Andrews",
  text: "O plano VPS com 2 GB atende esse cenário. Você prefere receber uma comparação com o de 4 GB?",
};

describe("Resposta da IA por voz", () => {
  it("usa o primeiro nome e inclui a apresentação no primeiro áudio", () => {
    expect(planSpokenReply(request)).toEqual({
      speech: "Olá, Sidney! Sou Nea, assistente virtual. " + request.text + " Vou enviar os detalhes por escrito.",
      sendWritten: true,
    });
  });

  it("usa áudio após texto somente quando a política ou a primeira apresentação permite", () => {
    expect(planSpokenReply({ ...request, incomingAudio: false })).toBeNull();
    expect(planSpokenReply({ ...request, incomingAudio: false, settings: { ...request.settings, mode: "always" } })).not.toBeNull();
    expect(planSpokenReply({ ...request, incomingAudio: false, settings: { ...request.settings, introduceOnText: true } })).not.toBeNull();
    expect(planSpokenReply({ ...request, incomingAudio: false, spokeBefore: true, settings: { ...request.settings, introduceOnText: true } })).toBeNull();
  });

  it("deixa links por escrito mesmo se o operador escolheu somente áudio", () => {
    const speech = planSpokenReply({ ...request,
      text: "Segue a proposta. https://crm.example/p/abc",
      settings: { ...request.settings, output: "audio" },
    });
    expect(speech?.sendWritten).toBe(true);
    expect(speech?.speech).not.toContain("https://");
    expect(speech?.speech).toContain("Segue a proposta.");
  });

  it("permite áudio sem texto e não repete a apresentação no mesmo atendimento", () => {
    expect(planSpokenReply({ ...request, spokeBefore: true, settings: { ...request.settings, output: "audio" } }))
      .toEqual({ speech: request.text, sendWritten: false });
  });
});
