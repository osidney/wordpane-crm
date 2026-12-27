import { expect, it } from "vitest";
import {
  defaults, directoryRows, formState, selectForms,
  type DirectoryFilters, type FormItem,
} from "@/components/forms/directory";

const example: FormItem = {
  id: "a", live: true, views: 10, total: 3, revision: 1,
  draft: {
    title: "Orçamento", intro: "", button: "Enviar", success: "Obrigado",
    color: "#007d3b", fields: [], owner: "ana", stage: "lead", minutes: 60,
    rotate: false, whatsapp: "", greeting: "", schedule: false,
  },
};
const items = [
  example,
  { ...example, id: "b", live: false, views: 0, total: 0, draft: { ...example.draft, title: "Contato", rotate: true } },
  { ...example, id: "c", live: false, draft: { ...example.draft, paused: true } },
  { ...example, id: "d", hasChanges: true, total: 2, views: 5 },
  { ...example, id: "e", total: 0, views: 90 },
  { ...example, id: "f", total: 0, views: 0 },
];
const rows = directoryRows(items, [{ id: "ana", name: "Ana Lúcia" }], [
  { id: "lead", name: "Entrada", funnel: "Serviços", fid: "serv" },
]);
const find = (config: Partial<DirectoryFilters>) =>
  selectForms(rows, { ...defaults, ...config }).map(({ item }) => item.id);

it("combina situação, busca sem acentos e termos de campos diferentes", () => {
  expect(find({ text: "  orcamento lucia   SERVICOS entrada ", filter: "live" })).toEqual(["a", "d", "e", "f"]);
  expect(find({ text: "rodizio contato" })).toEqual(["b"]);
  expect(find({ text: "rodizio ana" })).toEqual([]);
  expect(find({ text: "outra equipe" })).toEqual([]);
});
it("distingue rascunhos, pausas e alterações ainda não publicadas", () => {
  expect(find({ filter: "draft" })).toEqual(["b"]);
  expect(find({ filter: "paused" })).toEqual(["c"]);
  expect(find({ filter: "changed" })).toEqual(["d"]);
  expect(formState({ ...example, hasChanges: true })).toBe("Publicado");
});
it("exige publicação e visita para sinalizar formulários sem respostas", () => {
  expect(find({ filter: "unanswered" })).toEqual(["e"]);
});
it("ordena sem modificar o diretório e deixa taxas desconhecidas abaixo das taxas zero", () => {
  expect(find({ filter: "live", sort: "conversion" })).toEqual(["d", "a", "e", "f"]);
  expect(find({ filter: "live", sort: "views" })).toEqual(["e", "a", "d", "f"]);
  expect(find({ filter: "live", sort: "answers" })).toEqual(["a", "d", "e", "f"]);
  expect(find({ sort: "title" })[0]).toBe("b");
  expect(find({})).toEqual(["a", "b", "c", "d", "e", "f"]);
});
it("indica cadastros ausentes sem supor responsável ou destino", () => {
  expect(directoryRows([example], [], [])[0]).toMatchObject({ owner: "Revisar responsável", destination: "Revisar etapa" });
});
