import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { getSql } from "@/lib/db";
import {
  createTask,
  patchTask,
  listTasks,
  taskDetails,
  addTaskComment,
  attachTaskFile,
  readTaskFile,
} from "@/server/tasks/service";
import { parseAttachment, readUpload } from "@/server/tasks/attachments";
vi.mock("@/server/tasks/sources", () => ({
  validateTaskLinks: vi.fn(),
  resolveTaskLinks: vi.fn(async () => []),
}));
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.CRM_TASKS_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
  /^\/qa_tasks_\w+$/.test(url.pathname);
describe.runIf(enabled)(
  "tarefas pessoais e compartilhadas no PostgreSQL",
  () => {
    const org = randomUUID(),
      other = randomUUID(),
      users = Array.from({ length: 5 }, () => randomUUID()),
      members = users.map(() => randomUUID());
    const ctx = (i: number) => ({
      organizationId: i === 4 ? other : org,
      userId: users[i]!,
    });
    beforeAll(async () => {
      const sql = getSql();
      for (const id of [org, other])
        await sql`insert into organization(id,name,slug) values(${id},'QA',${id})`;
      for (let i = 0; i < users.length; i++) {
        await sql`insert into "user"(id,name,email) values(${users[i]!},${"Equipe " + i},${users[i] + "@example.org"})`;
        await sql`insert into member(id,user_id,organization_id,role) values(${members[i]!},${users[i]!},${ctx(i).organizationId},'member')`;
      }
    });
    afterAll(async () => {
      for (const id of [org, other])
        await getSql()`delete from organization where id=${id}`;
      for (const id of users) await getSql()`delete from "user" where id=${id}`;
    });
    it("delega, compartilha e protege comentários e arquivos por organização e participante", async () => {
      const task = await createTask(ctx(0), {
        title: "Conferir proposta",
        assigneeId: members[1]!,
        participantIds: [members[2]!],
      });
      expect((await listTasks(ctx(1))).items.map((r) => r.id)).toContain(
        task.id,
      );
      expect(
        (await listTasks(ctx(2), "shared")).items.map((r) => r.id),
      ).toContain(task.id);
      expect(
        (await listTasks(ctx(0), "delegated")).items.map((r) => r.id),
      ).toContain(task.id);
      expect((await listTasks(ctx(3))).items.map((r) => r.id)).not.toContain(
        task.id,
      );
      await expect(taskDetails(ctx(4), task.id)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        patchTask(ctx(2), task.id, { revision: 1, status: "done" }),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        addTaskComment(ctx(3), task.id, "Outra equipe"),
      ).rejects.toMatchObject({ status: 404 });
      await addTaskComment(ctx(2), task.id, "Pronto para revisar");
      const file = await attachTaskFile(
        ctx(2),
        task.id,
        parseAttachment("notas.txt", Buffer.from("Linha de teste")),
      );
      const detail = await taskDetails(ctx(0), task.id);
      expect(detail.comments[0]?.authorId).toBe(members[2]);
      expect(detail.attachments[0]?.url).toBe(file.url);
      const fid = file.url.split("/").pop()!;
      expect(
        (await readTaskFile(ctx(1), task.id, fid)).content.toString(),
      ).toBe("Linha de teste");
      await expect(readTaskFile(ctx(3), task.id, fid)).rejects.toMatchObject({
        status: 404,
      });
      const updated = await patchTask(ctx(1), task.id, {
        revision: 1,
        participantIds: [],
      });
      expect(updated.revision).toBe(2);
      await expect(readTaskFile(ctx(2), task.id, fid)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        patchTask(ctx(1), task.id, { revision: 2, assigneeId: members[4] }),
      ).rejects.toMatchObject({ status: 422 });
    });
    it("garante idempotência, conflitos de versão e renovação de lembrete", async () => {
      const args = {
        title: "Quinta-feira",
        dueAt: "2026-12-10T14:00:00.000Z",
        reminderMinutes: 0,
        requestId: randomUUID(),
      };
      const [one, two] = await Promise.all([
        createTask(ctx(0), args),
        createTask(ctx(0), args),
      ]);
      expect(one.id).toBe(two.id);
      await expect(
        createTask(ctx(0), { ...args, title: "Diferente" }),
      ).rejects.toMatchObject({ status: 409 });
      const sql = getSql();
      await sql`update crm_task set reminder_seen_at=now() where id=${one.id}`;
      await patchTask(ctx(0), one.id, { revision: 1, title: "Quinta" });
      expect(
        (await sql`select reminder_seen_at from crm_task where id=${one.id}`)[0]
          ?.reminder_seen_at,
      ).toBeTruthy();
      await expect(
        patchTask(ctx(0), one.id, { revision: 1, status: "done" }),
      ).rejects.toMatchObject({ status: 409 });
      await patchTask(ctx(0), one.id, { revision: 2, status: "done" });
      const row = await patchTask(ctx(0), one.id, {
        revision: 3,
        status: "open",
        dueAt: null,
      });
      expect(row.reminderMinutes).toBeNull();
      expect(row.completedAt).toBeNull();
      expect(
        (await sql`select reminder_seen_at from crm_task where id=${one.id}`)[0]
          ?.reminder_seen_at,
      ).toBeNull();
    });
  },
);
describe("arquivos privados das tarefas", () => {
  it("aceita arquivos de texto e descarta travessia de caminho e conteúdo incompatível", () => {
    expect(parseAttachment("../texto.txt", Buffer.from("Tarefa")).name).toBe(
      "texto.txt",
    );
    expect(() =>
      parseAttachment("imagem.jpg", Buffer.from("imagem incorreta")),
    ).toThrow("válido");
    expect(() =>
      parseAttachment("arquivo.txt", Buffer.alloc(5 * 1024 * 1024 + 1)),
    ).toThrow("5 MB");
  });
  it("aceita um único arquivo no formulário", async () => {
    const form = new FormData();
    form.append("file", new Blob(["Olá"]), "dados.txt");
    expect(
      (
        await readUpload(
          new Request("https://crm.example.org", {
            method: "POST",
            body: form,
          }),
        )
      ).name,
    ).toBe("dados.txt");
    form.append("file", new Blob(["Mais"]), "outro.txt");
    await expect(
      readUpload(
        new Request("https://crm.example.org", { method: "POST", body: form }),
      ),
    ).rejects.toThrow("único");
  });
});
