import { it, expect } from "vitest";
import { importPlan, internationalPhone } from "@/lib/fence-import";
const alice = {
  id: 12,
  name: "Alice",
  phone: "5551999990000",
  status: "active",
};
const local = {
  id: "ct1",
  phone: alice.phone,
  waIdentity: alice.phone,
  archivedAt: null,
  baseUrl: null,
  clientId: null,
};
it("conserva números brasileiros sem duplicar o DDI e exige DDI para um número local", () => {
  expect(internationalPhone("(51) 99999-0000", "+55")).toBe(alice.phone);
  expect(internationalPhone(alice.phone, "55")).toBe(alice.phone);
  expect(internationalPhone("51999990000", "")).toBe("");
});
it("protege vínculos, inclusive quando outro cadastro compartilha o telefone fora do filtro", () => {
  const plan = (
    clients = [alice],
    contacts: Parameters<typeof importPlan>[1] = []
  ) =>
    importPlan(clients, contacts, "https://exemplo.test", "active")[0]!.action;
  expect(plan()).toBe("create");
  expect(plan([alice], [local])).toBe("link");
  expect(
    plan([alice], [{ ...local, baseUrl: "https://exemplo.test", clientId: 12 }])
  ).toBe("existing");
  expect(plan([alice, { ...alice, id: 13, status: "inactive" }])).toBe(
    "review"
  );
  expect(
    plan([alice], [{ ...local, baseUrl: "https://exemplo.test", clientId: 13 }])
  ).toBe("review");
  expect(
    plan(
      [alice],
      [
        {
          ...local,
          phone: "5551988888888",
          waIdentity: "5551988888888",
          baseUrl: "https://exemplo.test",
          clientId: 12,
        },
      ]
    )
  ).toBe("review");
});
