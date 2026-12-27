import { describe, expect, it } from "vitest";
import { tituloConNoLeidos } from "@/components/avisos-de-mensajes";

/** 045 — El contador de la pestaña, como «(3) WhatsApp». */
describe("tituloConNoLeidos", () => {
  it("antepone los chats sin leer", () => {
    expect(tituloConNoLeidos("WordPane CRM — Atendimento", 3)).toBe("(3) WordPane CRM — Atendimento");
  });
  it("sin pendientes deja el título limpio", () => {
    expect(tituloConNoLeidos("(3) WordPane CRM — Atendimento", 0)).toBe("WordPane CRM — Atendimento");
  });
  it("no apila contadores al actualizar", () => {
    expect(tituloConNoLeidos("(3) WordPane CRM — Atendimento", 5)).toBe("(5) WordPane CRM — Atendimento");
  });
  it("más de 99 se muestra como 99+", () => {
    expect(tituloConNoLeidos("WordPane CRM", 140)).toBe("(99+) WordPane CRM");
    expect(tituloConNoLeidos("(99+) WordPane CRM", 2)).toBe("(2) WordPane CRM");
  });
});
