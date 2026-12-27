import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  debeSonar,
  guardarSomCategoria,
  guardarSonido,
  preferenciasPermitemSom,
  setConversacionAbierta,
  silenciarConversa,
} from "@/components/avisos-de-mensajes";

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    },
    dispatchEvent: () => true,
  });
  vi.stubGlobal("document", { visibilityState: "visible", hasFocus: () => true });
});

afterEach(() => {
  setConversacionAbierta(null);
  vi.unstubAllGlobals();
});

it("silencia grupos por padrão e configura cada categoria sem afetar a outra", () => {
  expect(preferenciasPermitemSom({ conversationId: "individual" })).toBe(true);
  expect(preferenciasPermitemSom({ conversationId: "grupo-novo", group: true })).toBe(false);
  guardarSomCategoria(true, true);
  guardarSomCategoria(false, false);
  expect(preferenciasPermitemSom({ conversationId: "individual" })).toBe(false);
  expect(preferenciasPermitemSom({ conversationId: "grupo-novo", group: true })).toBe(true);
});

it("o controle geral de som silencia tudo e volta às preferências específicas ao religar", () => {
  guardarSomCategoria(true, true);
  silenciarConversa("grupo-1", true);
  guardarSonido(false);
  expect(preferenciasPermitemSom({ conversationId: "individual" })).toBe(false);
  expect(preferenciasPermitemSom({ conversationId: "grupo-2", group: true })).toBe(false);

  guardarSonido(true);
  expect(preferenciasPermitemSom({ conversationId: "grupo-1", group: true })).toBe(false);
  expect(preferenciasPermitemSom({ conversationId: "grupo-2", group: true })).toBe(true);
  silenciarConversa("grupo-1", false);
  expect(preferenciasPermitemSom({ conversationId: "grupo-1", group: true })).toBe(true);
});

it("toca apenas para mensagens recebidas fora da conversa em foco", () => {
  guardarSomCategoria(true, true);
  const message = { conversationId: "grupo-1", group: true };
  expect(debeSonar({ ...message, direction: "out" })).toBe(false);
  expect(debeSonar({ ...message, direction: "in" })).toBe(true);
  setConversacionAbierta(message.conversationId);
  expect(debeSonar({ ...message, direction: "in" })).toBe(false);
});
