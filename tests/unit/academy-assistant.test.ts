import { describe, it, expect } from "vitest";
import { passages, timeLabel, contextFor } from "@/lib/academy-transcript";
describe("Transcrições de cursos", () => {
  it("reconhece SRT e VTT com milissegundos e múltiplas linhas", () => {
    expect(
      passages(
        "WEBVTT\r\n\r\n1\r\n00:01:02.045 --> 00:01:05.045\r\nInício\r\nda aula\n\n2\n01:03:20,300 --> 01:03:22,530\nFim",
      ),
    ).toEqual([
      { seconds: 62, text: "Início da aula" },
      { seconds: 3800, text: "Fim" },
    ]);
  });
  it("preserva trechos sem marcação e identifica referências manuais", () => {
    expect(passages("Resumo\n[03:09] Aplicação\n70:05 Encerramento")).toEqual([
      { seconds: null, text: "Resumo" },
      { seconds: 189, text: "Aplicação" },
      { seconds: 4205, text: "Encerramento" },
    ]);
    expect(timeLabel(4205)).toBe("70:05");
  });
  it("seleciona conteúdo relevante inclusive ao final de aulas longas", () => {
    const result = contextFor(
      "Onde personalizar o contrato?",
      "Exemplo de aula. ".repeat(3000) + "\n30:10 Personalizar o contrato",
    );
    expect(result.length).toBeLessThanOrEqual(30);
    expect(result.at(-1)?.seconds).toBe(1810);
    expect(contextFor("oi", undefined)).toEqual([]);
  });
});
