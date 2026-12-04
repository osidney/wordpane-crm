import { describe, expect, it } from "vitest";
import { hasExplicitWhatsAppPermission } from "@/server/prospecting/auto-permission";

describe("autorização da empresa para abordagem automática", () => {
  const phone = "5511987654321";
  const now = Date.parse("2026-12-04T10:00:00Z");
  const permission = {
    channel: "whatsapp",
    destination: "(11) 98765-4321",
    allowed: true,
    source: "Aceite no formulário",
    date: "2026-12-03T10:00:00Z",
  };
  it("aceita o telefone correspondente com origem e data", () => {
    expect(hasExplicitWhatsAppPermission([permission], phone, now)).toBe(true);
  });
  it.each([
    [],
    [{ ...permission, channel: "email" }],
    [{ ...permission, destination: "(11) 99999-1111" }],
    [{ ...permission, source: " " }],
    [{ ...permission, date: "inválida" }],
    [{ ...permission, date: "2026-12-05T10:00:00Z" }],
    [permission, { ...permission, allowed: false }],
  ])("bloqueia ausência de aceite válido e revogação", (...entries) => {
    expect(hasExplicitWhatsAppPermission(entries, phone, now)).toBe(false);
  });
});
