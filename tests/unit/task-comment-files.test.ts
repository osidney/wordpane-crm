import { describe, expect, it } from "vitest";
import { clipboardFiles, taskPayload } from "@/components/tasks/task-files";
import { taskBatchCount, taskBatchLimit, taskFileError, taskFileLimit } from "@/lib/task-files";
import { readTaskFiles } from "@/server/tasks/attachments";

const upload = (form: FormData) =>
  new Request("https://crm.example.org/api/tasks/example/comments", { method: "POST", body: form });
const text = new File(["Revisar orçamento"], "proposta.txt", { type: "text/plain" });
const image = new File([Buffer.from("89504e470d0a1a0a", "hex")], "image.png", { type: "image/png" });
const comment = { body: "Veja", bodyHtml: "<p>Veja</p>", mentions: ["participante"] };

describe("anexos dos comentários de tarefas", () => {
  it("mantém o envio JSON sem arquivo e preserva o texto, a formatação e as menções com anexos", async () => {
    expect(taskPayload([], comment)).toBe(comment);
    const form = taskPayload([text, image], comment) as FormData;
    const result = await readTaskFiles(upload(form));
    expect(result.payload).toEqual(comment);
    expect(result.attachments).toMatchObject([
      { name: "proposta.txt", mime: "text/plain" },
      { name: "image.png", mime: "image/png" },
    ]);
  });
  it("mantém a colagem de texto e recupera capturas sem extensão ou disponíveis somente em items", () => {
    expect(clipboardFiles({ files: [], items: [{ kind: "string" }] } as unknown as DataTransfer)).toEqual([]);
    const capture = new File([image], "image", { type: "image/png" });
    const files = clipboardFiles({
      files: [], items: [{ kind: "file", getAsFile: () => capture }],
    } as unknown as DataTransfer);
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe("captura-1.png");
    expect(clipboardFiles({ files: [image, text] } as unknown as DataTransfer)).toEqual([image, text]);
  });
  it("aceita vários arquivos na ficha e rejeita o lote inteiro se um conteúdo for incompatível", async () => {
    const form = taskPayload([text, image]) as FormData;
    expect((await readTaskFiles(upload(form), false)).attachments).toHaveLength(2);
    form.append("file", text, "falso.pdf");
    await expect(readTaskFiles(upload(form), false)).rejects.toMatchObject({ status: 422 });
  });
  it("recusa campos extras, metadados inválidos, duplicados ou arquivos ausentes", async () => {
    const form = new FormData();
    form.append("payload", JSON.stringify(comment));
    await expect(readTaskFiles(upload(form))).rejects.toMatchObject({ status: 422 });
    form.append("file", text);
    form.append("commentId", "outro");
    await expect(readTaskFiles(upload(form))).rejects.toMatchObject({ status: 422 });
    form.delete("commentId");
    form.append("payload", "{}");
    await expect(readTaskFiles(upload(form))).rejects.toMatchObject({ status: 422 });
    form.set("payload", "{");
    await expect(readTaskFiles(upload(form))).rejects.toMatchObject({ status: 422 });
  });
  it("limita quantidade, tamanho e transmissão sem depender de Content-Length", async () => {
    const form = taskPayload(Array(taskBatchCount + 1).fill(text), comment) as FormData;
    await expect(readTaskFiles(upload(form))).rejects.toMatchObject({ status: 413 });
    expect(taskFileError([{ name: "a.txt", size: taskFileLimit + 1 }])).toContain("5 MB");
    expect(taskFileError([{ name: "a.txt", size: taskFileLimit }, { name: "b.txt", size: taskBatchLimit - taskFileLimit + 1 }])).toContain("8 MB");
    const request = new Request("https://crm.example.org/api/tasks", {
      method: "POST", headers: { "content-type": "multipart/form-data; boundary=abc" },
      body: new Uint8Array(taskBatchLimit + 1024 * 1024 + 1),
    });
    request.headers.delete("content-length");
    await expect(readTaskFiles(request)).rejects.toMatchObject({ status: 413 });
  });
});
