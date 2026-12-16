import { afterEach, expect, test, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerDetails } from "@/components/forms/answer-details";
import { FinanceResults } from "@/components/results/operations-section";
import { mediaRequest } from "@/lib/instagram-media-request";
import { interruptedQualification, qualificationFailure } from "@/server/prospecting/outreach-diagnostics";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("respostas preservam listas, objetos, campos extras e valores falsos", () => {
  const html = renderToStaticMarkup(createElement(AnswerDetails, { value: {
    socials: [{ instagram: "@empresa" }, { extraField: [0, false, "<script>"] }],
  }}));
  for (const part of ["Redes sociais", "@empresa", "Extra Field", ">0<", "Não", "&lt;script&gt;"])
    expect(html).toContain(part);
  expect(html).not.toContain("[object Object]");
});

test("a dependência financeira só aparece após concluir a consulta", () => {
  const render = (loading: boolean) => renderToStaticMarkup(createElement(FinanceResults, { data: null, loading }));
  expect(render(true)).toContain("Calculando");
  expect(render(true)).not.toContain("conta Asaas ativa");
  expect(render(false)).toContain("conta Asaas ativa");
});

test("falhas internas da prospecção identificam a etapa sem detalhes externos", () => {
  expect(interruptedQualification("company")).toContain("ler a ficha");
  expect(interruptedQualification("generation")).toContain("geração");
  expect(interruptedQualification("saving")).toContain("salvar");
  const failure = { kind: "timeout" as const, message: "segredo" };
  expect(qualificationFailure(failure)).not.toContain("segredo");
});

test("a mídia não fica indefinidamente em carregamento", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn((_, {signal}) => new Promise((_, reject) =>
    signal.addEventListener("abort", () => reject(signal.reason)))));
  const check = expect(mediaRequest("/media")).rejects.toThrow("15 segundos");
  await vi.advanceTimersByTimeAsync(15000);
  await check;
});

test("a mídia distingue lista vazia de indisponibilidade", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({posts: []}))
    .mockResolvedValueOnce(new Response("erro", {status: 502})));
  await expect(mediaRequest("/media")).resolves.toEqual({posts: []});
  await expect(mediaRequest("/media")).rejects.toThrow("Tente novamente");
});
