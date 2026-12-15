import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/agent/team/source/route";
import { pdfSource, words } from "@/server/ai/source-pdf";
import { readPage } from "@/server/ai/source-page";

const run = vi.hoisted(() =>
  vi.fn<(program: string, args: string[]) => string>(),
);
vi.mock("node:child_process", () => ({
  execFile: (
    program: string,
    args: string[],
    opts: { encoding: string },
    done: (error: null, out: Buffer | string) => void,
  ) => {
    const value = run(program, args);
    done(null, opts.encoding === "buffer" ? Buffer.from(value) : value);
    return {};
  },
}));
vi.mock("@/lib/api", () => ({
  withAuth:
    (
      fn: (
        s: { role: string; organizationId: string },
        req: Request,
      ) => Promise<Response>,
    ) =>
    (req: Request) =>
      fn({ role: "owner", organizationId: "qa" }, req),
  apiError: (status: number) => new Response(null, { status }),
}));
vi.mock("@/server/whatsapp/media", () => ({}));
vi.mock("@/server/inbox/descarga-remota", () => ({ lookupPublico: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
beforeEach(() => {
  run.mockReset();
});
const request = (kind: string, text = "arquivo") =>
  POST(
    new Request("http://localhost/api/agent/team/source?kind=" + kind, {
      method: "POST",
      body: text,
      headers: { "content-length": String(Buffer.byteLength(text)) },
    }),
  );
const word = (text: string, score: number) =>
  ["5", 1, 1, 1, 1, 1, 0, 0, 50, 20, score, text].join("\t");
it("separa páginas textuais e digitalizadas e exige revisão de OCR incerto", async () => {
  run.mockImplementation((cmd) =>
    cmd === "pdftotext"
      ? "Tabela de preços\f\f"
      : cmd === "pdftoppm"
        ? "raster"
        : word("Plano", 76),
  );
  const result = await (await request("pdf")).json();
  expect(result).toEqual({
    body: "[Página 1]\nTabela de preços\n\n[Página 2]\nPlano",
    truncated: false,
    review: true,
    ocr: [{ page: 2, confidence: 76 }],
  });
  expect(run.mock.calls[1]?.[1]).toContain("2");
  expect(run).toHaveBeenCalledTimes(3);
});
it("não retorna prévia parcial de página ilegível ou arquivo excessivo", async () => {
  run
    .mockReturnValueOnce("Teste\f\f")
    .mockReturnValueOnce("raster")
    .mockReturnValueOnce("header");
  expect((await request("pdf")).status).toBe(422);
  run.mockReturnValueOnce("\f".repeat(13));
  await expect(pdfSource(Buffer.from("pdf"))).rejects.toThrow();
  await expect(pdfSource(Buffer.alloc(5000001))).rejects.toThrow();
  expect(run).toHaveBeenCalledTimes(4);
});
it("calcula confiança pelas palavras reconhecidas, sem contar cabeçalhos", () => {
  expect(
    words(["header", word("Plano", 90), word("anual", 100)].join("\n")),
  ).toEqual({ text: "Plano anual", confidence: 95 });
});
it("marca truncamento ao exceder 60 páginas ou 30 mil caracteres", async () => {
  run.mockReturnValueOnce("teste\f".repeat(61));
  const pdf = await (await request("pdf")).json();
  expect(pdf.truncated).toBe(true);
  expect(pdf.body).not.toContain("[Página 61]");
  expect((await (await request("txt", "a".repeat(30001))).json()).review).toBe(
    true,
  );
});
it("preserva TXT e extrai texto do conteúdo DOCX", async () => {
  expect((await (await request("txt", "Plano mensal")).json()).body).toBe(
    "Plano mensal",
  );
  run.mockReturnValueOnce("<w:t>Contrato</w:t>");
  expect((await (await request("docx")).json()).body).toBe("Contrato");
  expect(run.mock.calls[0]?.[0]).toBe("bsdtar");
});
it("aceita apenas HTTPS público sem senha, porta customizada ou IP literal", async () => {
  for (const url of [
    "http://example.org",
    "https://u:p@example.org",
    "https://example.org:444",
    "https://127.0.0.1",
  ])
    await expect(readPage(url)).rejects.toThrow();
});
