import { describe, expect, it } from "vitest";
import { responseCadenceDelay } from "@/lib/agent-response-cadence";

describe("ritmo de resposta do agente", () => {
  it("adapta a pausa ao tamanho da resposta com limite de 2,5 s", () => {
    expect(responseCadenceDelay("natural", "Olá!", 0)).toBe(545);
    expect(responseCadenceDelay("natural", "uma resposta longa ".repeat(90), 0)).toBe(2500);
  });

  it("considera o tempo que o cliente já esperou", () => {
    expect(responseCadenceDelay("natural", "Como posso ajudar?", 8850)).toBe(150);
    expect(responseCadenceDelay("natural", "Como posso ajudar?", 9000)).toBe(0);
    expect(responseCadenceDelay("natural", "Olá!", -400)).toBe(545);
  });

  it("permite enviar sem uma pausa adicional", () => {
    expect(responseCadenceDelay("immediate", "Como posso ajudar?", 0)).toBe(0);
  });
});
