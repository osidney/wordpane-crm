import { describe, expect, it } from "vitest";
import { allowedPetTransitions, petshopInput } from "@/server/petshop/model";

describe("pet shop", () => {
  it("preserva as etapas do atendimento e não permite reabrir retirada ou cancelamento", () => {
    expect(allowedPetTransitions("booked")).toEqual(["received", "cancelled"]);
    expect(allowedPetTransitions("received")).toContain("in_progress");
    expect(allowedPetTransitions("in_progress")).toContain("ready");
    expect(allowedPetTransitions("ready")).toEqual(["picked_up"]);
    expect(allowedPetTransitions("picked_up")).toEqual([]);
    expect(allowedPetTransitions("cancelled")).toEqual([]);
  });

  it("transforma preços com vírgula em centavos sem arredondar frações inválidas", () => {
    const service = { op: "service", name: "Hotel", category: "boarding", duration: "1440", capacity: "5" };
    expect(petshopInput.parse({ ...service, price: "139,90" })).toMatchObject({ price: 13990, capacity: 5 });
    expect(petshopInput.safeParse({ ...service, price: "139,901" }).success).toBe(false);
    expect(petshopInput.safeParse({ ...service, price: "139.90", capacity: "0" }).success).toBe(false);
  });

  it("rejeita data impraticável e horário inválido no formulário de reserva", () => {
    const uuid = "5d6b96db-0581-42c3-b634-fe4c9c019a5e";
    const booking = { op: "book", pet: uuid, service: uuid };
    expect(petshopInput.safeParse({ ...booking, day: "2028-02-30", time: "12:45" }).success).toBe(false);
    expect(petshopInput.safeParse({ ...booking, day: "2028-02-29", time: "25:00" }).success).toBe(false);
    expect(petshopInput.safeParse({ ...booking, day: "2028-02-29", time: "23:00" }).success).toBe(true);
  });
});
