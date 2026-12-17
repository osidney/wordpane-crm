import { expect, it } from "vitest";
import { operationSpec } from "@/lib/business-operation";
import type { BusinessConversationRecord } from "@/lib/business-conversation";

function item(status: string, query = ""): BusinessConversationRecord {
  return {
    title: "Registro",
    id: "123",
    detail: "",
    status,
    href: "/ficha?" + query,
  };
}
it("mantém consulta sem ação sobre fichas, pedidos externos à etapa ou compromissos já confirmados", () => {
  expect(operationSpec("clinic", item("Agendado"))).toBeUndefined();
  expect(
    operationSpec("barber", item("Confirmado", "atendimento=123")),
  ).toBeUndefined();
  expect(operationSpec("petshop", item("Recebido"))).toBeUndefined();
  for (const status of [
    "Aguardando Pix",
    "Pronto",
    "Concluído",
    "Cancelado",
    "Saiu para entrega",
  ])
    expect(operationSpec("food", item(status))).toBeUndefined();
});
it("restringe as ações à próxima fase, sem baixa financeira nem retirada automática", () => {
  expect(operationSpec("food", item("Novo"))?.action).toBe("preparing");
  expect(operationSpec("food", item("Em preparo"))?.action).toBe("ready");
  for (const [status, action] of [
    ["Agendado", "receive"],
    ["Recebido", "start"],
    ["Em atendimento", "ready"],
    ["Retirado", "reminder"],
  ] as const)
    expect(operationSpec("petshop", item(status, "reserva=123"))?.action).toBe(
      action,
    );
  expect(
    operationSpec("petshop", item("Pronto para retirada", "reserva=123")),
  ).toBeUndefined();
});
