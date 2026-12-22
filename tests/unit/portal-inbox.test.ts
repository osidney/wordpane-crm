import { test, expect } from "vitest";
import {
  portalItem,
  portalOrigin,
  portalHref,
  type PortalRow,
} from "@/lib/portal-inbox";
import { interaction, waiting } from "@/lib/inbox-social";
const row: PortalRow = {
  id: "a",
  name: "Pessoa",
  title: "Dúvida na aula Vendas",
  status: "open",
  lastId: "m",
  time: "2026-12-22",
  preview: "Olá",
  author: "customer",
  assigneeId: "a1",
  unread: true,
};
test("portal não é direct nem e-mail e preserva a atribuição", () => {
  const item = portalItem(row);
  expect(interaction(item)).toBe("portal");
  expect(item.assigneeId).toBe("a1");
  expect(item.unread).toBe(true);
  expect(waiting(item)).toBe(true);
  expect(
    waiting(portalItem({ ...row, status: "progress", assigneeId: null })),
  ).toBe(true);
  expect(portalHref("a&b")).toBe("/inbox?portal=a%26b");
});
test("fila de resposta depende da última mensagem e situação, não da leitura", () => {
  expect(waiting(portalItem({ ...row, unread: false }))).toBe(true);
  expect(waiting(portalItem({ ...row, author: "team" }))).toBe(false);
  expect(waiting(portalItem({ ...row, status: "waiting" }))).toBe(false);
  const done = portalItem({ ...row, status: "resolved" });
  expect(done.archived).toBe(true);
  expect(waiting(done)).toBe(false);
  expect(done.unread).toBe(false);
});
test("identifica os assuntos gerados pelos módulos do portal", () => {
  expect(portalOrigin(row.title)).toBe("Aula");
  expect(portalOrigin("Orçamento · Site")).toBe("Orçamento");
  expect(portalOrigin("Troca de plano · Site")).toBe("Contrato");
  expect(portalOrigin("Dúvida geral")).toBe("Solicitação");
});
