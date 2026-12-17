import { it, expect } from "vitest";
import { businessSummary, selectedBusinesses } from "@/lib/agent-business";
import { verticalIds } from "@/lib/verticals";
import type { Decision } from "@/lib/agent-team";

it("negócios exigem autorização explícita e revisão para registros sensíveis", () => {
  const d = {
    mode: "auto",
    agent: { policy: { businessModules: verticalIds } },
  } as Decision;
  expect(selectedBusinesses(d)).toEqual([
    "agro",
    "projects",
    "agency",
    "barber",
    "petshop",
    "food",
  ]);
  expect(selectedBusinesses({ ...d, mode: "copilot" })).toEqual(verticalIds);
  expect(selectedBusinesses({ ...d, mode: "observe" })).toEqual([]);
  expect(selectedBusinesses({ ...d, agent: undefined })).toEqual([]);
});
it("omite anotações, identificadores, links, prazos internos e módulos sem permissão", () => {
  const record = {
    id: "secreto",
    href: "secreto",
    detail: "secreto",
    status: "Aberto",
    title: "secreto",
    date: { label: "Prazo interno", value: "secreto" },
  };
  const summary = businessSummary(
    [
      { module: "food", records: [record] },
      { module: "legal", records: [record] },
    ],
    ["legal"],
  );
  expect(JSON.stringify(summary)).not.toContain("secreto");
  expect(summary).toEqual([
    { modulo: "Advocacia", registros: [{ situacao: "Aberto" }] },
  ]);
});
