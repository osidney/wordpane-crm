import { tasks as pushTaskReminders } from "@/server/push/reminders";
const notified = vi.hoisted(()=>vi.fn());
vi.mock("@/server/push/web",()=>({notifyEvent:notified,pushConfig:()=>undefined}));
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { getSql } from "@/lib/db";
import {
  createTask,
  deleteTask,
  setMyTaskList,
  patchTask,
  listTasks,
  listSubtasks,
  taskDetails,
  addTaskComment,
  olderTaskComments,
  attachTaskFile,
  listTaskFiles,
  readTaskFile,
  removeTaskFile,
} from "@/server/tasks/service";
import { createTaskList, myTaskLists } from "@/server/tasks/lists";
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
    it("separa alertas da tarefa e revalida o acesso antes do push",async()=>{
      const pg=getSql();
      await pg`insert into settings_module(organization_id,module) values(${org},'tasks') on conflict do nothing`;
      const task=await createTask(ctx(0),{title:"Lembrar",dueAt:new Date(Date.now()+60000).toISOString(),reminderMinutes:5,reminders:[5,2],coassigneeIds:[members[1]!]});
      await pushTaskReminders(org);
      expect(notified).toHaveBeenCalledTimes(2);
      expect(new Set(notified.mock.calls.map(c=>c[2])).size).toBe(2);
      const viewer=(i:number)=>({...ctx(i),role:"member"});
      const check=notified.mock.calls[0]![3];
      expect(await check(viewer(0))).toBe(true);
      expect(await check(viewer(1))).toBe(true);
      expect(await check(viewer(2))).toBe(false);
      await pg`update crm_task set reminder_seen_at=now() where id=${task.id}`;
      expect(await check(viewer(0))).toBe(false);
      expect(await check(viewer(1))).toBe(true);
      await deleteTask({...ctx(0),role:"member"},task.id,task.revision);
    });
    it("aplica planejamento, dependências e sessões de foco por organização",async()=>{
      const a=await createTask(ctx(0),{title:"Preparar",priority:3,tags:[{name:"Venda",color:"#112233"}],estimateMinutes:15,dueAt:"2030-01-02T12:00:00Z",reminders:[5,15,5]});
      expect(a).toMatchObject({priority:3,reminders:[15,5],tags:[{name:"Venda",color:"#112233"}]});
      await expect(createTask(ctx(4),{title:"Outra",dependencyIds:[a.id]})).rejects.toMatchObject({status:422});
      await expect(patchTask(ctx(0),a.id,{revision:1,startAt:"2030-02-01T00:00:00Z"})).rejects.toMatchObject({status:422});
      const b=await createTask(ctx(0),{title:"Enviar",dependencyIds:[a.id]});
      expect(b.blocked).toBe(true);
      await expect(patchTask(ctx(0),a.id,{revision:1,dependencyIds:[b.id]})).rejects.toMatchObject({status:409});
      await expect(patchTask(ctx(0),b.id,{revision:1,status:"done"})).rejects.toMatchObject({status:409});
      await patchTask(ctx(0),a.id,{revision:1,status:"done"});
      const timer=await patchTask(ctx(0),b.id,{revision:1,timer:"pomodoro"});
      expect(timer.timerLimit).toBe(1500);
      await getSql()`update crm_task set timer_started_at=now()-interval '1 hour' where id=${b.id}`;
      const stop=await patchTask(ctx(0),b.id,{revision:timer.revision,timer:"stop"});
      expect(stop).toMatchObject({spentSeconds:1500,timerStartedAt:null,blocked:false});
      expect((await taskDetails(ctx(0),b.id)).events[0]?.changes).toContain("spent_seconds");
      await deleteTask({...ctx(0),role:"member"},b.id,stop.revision);
      await deleteTask({...ctx(0),role:"member"},a.id,2);
    });
    it("pagina comentários e notifica apenas participantes da tarefa mencionados", async () => {
      const task = await createTask(ctx(0), {title:"Discussão da proposta",participantIds:[members[2]!]});
      await expect(addTaskComment(ctx(0),task.id,"Revisar",[members[3]!])).rejects.toMatchObject({status:422});
      for (let i=0;i<31;i++) await addTaskComment(ctx(0),task.id,"Comentário "+i);
      const comment = await addTaskComment(ctx(0),task.id,"Confira a proposta",[members[2]!,members[2]!]);
      const detail = await taskDetails(ctx(2),task.id);
      expect(detail.comments).toHaveLength(30);
      expect(detail.hasOlderComments).toBe(true);
      expect(detail.comments[0]).toMatchObject({id:comment.id,mentionedIds:[members[2]]});
      const older = await olderTaskComments(ctx(2),task.id,detail.comments.at(-1)!.id);
      expect(older.comments.map(c=>c.body)).toEqual(["Comentário 1","Comentário 0"]);
      expect(older.hasOlderComments).toBe(false);
      await expect(olderTaskComments(ctx(4),task.id,comment.id)).rejects.toMatchObject({status:404});
    });
    it("vincula arquivos à tarefa e ao comentário de forma atômica e privada", async () => {
      const pg = getSql();
      const file = parseAttachment("proposta.txt", Buffer.from("Para revisar"));
      const input = { title: "Proposta", requestId: randomUUID(), participantIds: [members[2]!] };
      const task = await createTask(ctx(0), input, [file]);
      expect(task.attachmentCount).toBe(1);
      const replay = await createTask(ctx(0), input, [file]);
      expect(replay).toMatchObject({ id: task.id, attachmentCount: 1 });
      await expect(createTask(ctx(0), input, [{ ...file, name: "outra.txt" }])).rejects.toMatchObject({ status: 409 });
      const edited = await patchTask(ctx(0), task.id, { revision: 1, title: "Contrato" }, [file]);
      expect(edited.attachmentCount).toBe(2);
      await expect(addTaskComment(ctx(0), task.id, "")).rejects.toMatchObject({ status: 422 });
      await expect(addTaskComment(ctx(4), task.id, "", [], null, [file])).rejects.toMatchObject({ status: 404 });
      await expect(addTaskComment(ctx(3), task.id, "", [], null, [file])).rejects.toMatchObject({ status: 404 });
      await expect(addTaskComment(ctx(2), task.id, "Falha", [], null, [
        file, { ...file, content: Buffer.alloc(0) },
      ])).rejects.toMatchObject({ code: "23514" });
      const comment = await addTaskComment(ctx(2), task.id, "", [members[0]!], null, [file, { ...file, name: "contato.txt" }]);
      const detail = await taskDetails(ctx(0), task.id);
      expect(detail.comments).toHaveLength(1);
      expect(detail.comments[0]).toMatchObject({ id: comment.id, body: "", mentionedIds: [members[0]] });
      expect(detail.attachments).toHaveLength(4);
      const metadata = await listTaskFiles(ctx(2), task.id);
      expect(metadata).toEqual(detail.attachments);
      expect(metadata.every(f => !("content" in f))).toBe(true);
      await expect(listTaskFiles(ctx(3), task.id)).rejects.toMatchObject({ status: 404 });
      await expect(listTaskFiles(ctx(4), task.id)).rejects.toMatchObject({ status: 404 });
      const linked = detail.attachments.filter(f => f.commentId === comment.id);
      expect(linked).toHaveLength(2);
      expect(linked[0]).not.toHaveProperty("content");
      const fid = linked[0]!.url.split("/").pop()!;
      expect((await readTaskFile(ctx(0), task.id, fid)).content.toString()).toBe("Para revisar");
      await expect(readTaskFile(ctx(4), task.id, fid)).rejects.toMatchObject({ status: 404 });
      const other = await createTask(ctx(0), { title: "Separada" });
      await expect(readTaskFile(ctx(0), other.id, fid)).rejects.toMatchObject({ status: 404 });
      await expect(pg`update crm_task_attachment set task_id=${other.id} where id=${fid}`).rejects.toMatchObject({ code: "23503" });
      await pg`delete from crm_task_comment where id=${comment.id}`;
      expect((await taskDetails(ctx(0), task.id)).attachments).toHaveLength(2);
      await deleteTask({ ...ctx(0), role: "member" }, task.id, edited.revision);
      await deleteTask({ ...ctx(0), role: "member" }, other.id, other.revision);
    });
    it("limita a remoção de arquivos à tarefa, à autoria e à permissão de escrita", async () => {
      const actor = (i: number) => ({ ...ctx(i), role: "member" });
      const creator = actor(0), owner = actor(1), participant = actor(2);
      const readOnly = {
        ...creator,
        access: {
          memberId: members[0]!, confidential: false,
          policy: { scope: "all" as const, triage: true, modules: { tasks: "read" as const }, actions: [] },
        },
      };
      const task = await createTask(creator, { title: "Conferir anexos", assigneeId: members[1]!, participantIds: [members[2]!] });
      const second = await createTask(creator, { title: "Outra tarefa" });
      const upload = parseAttachment("notas.txt", Buffer.from("Arquivo privado"));
      const direct = await attachTaskFile(creator, task.id, upload);
      const comment = await addTaskComment(participant, task.id, "Preservar comentário", [], null, [upload, upload]);
      const [first, last] = comment.attachments;

      const rights = async (user: typeof creator) => new Map((await listTaskFiles(user, task.id)).map(f => [f.id, f.canRemove]));
      expect((await rights(participant)).get(direct.id)).toBe(false);
      expect((await rights(participant)).get(first!.id)).toBe(true);
      expect((await rights(owner)).get(first!.id)).toBe(true);
      expect((await rights(readOnly)).get(direct.id)).toBe(false);
      expect((await taskDetails(creator, task.id)).attachments.every(f => f.canRemove)).toBe(true);

      for (const denied of [readOnly, participant])
        await expect(removeTaskFile(denied, task.id, direct.id)).rejects.toMatchObject({ status: 403 });
      for (const hidden of [actor(3), actor(4)])
        await expect(removeTaskFile(hidden, task.id, direct.id)).rejects.toMatchObject({ status: 404 });
      await expect(removeTaskFile(creator, second.id, direct.id)).rejects.toMatchObject({ status: 404 });
      expect((await listTaskFiles(creator, task.id))).toHaveLength(3);

      await removeTaskFile(participant, task.id, first!.id);
      await expect(readTaskFile(participant, task.id, first!.id)).rejects.toMatchObject({ status: 404 });
      expect((await readTaskFile(participant, task.id, last!.id)).content.toString()).toBe("Arquivo privado");
      await removeTaskFile(owner, task.id, direct.id);
      const results = await Promise.allSettled([removeTaskFile(creator, task.id, last!.id), removeTaskFile(creator, task.id, last!.id)]);
      expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: { status: 404 } });

      const after = await taskDetails(creator, task.id);
      expect(after.task.attachmentCount).toBe(0);
      expect(after.comments).toMatchObject([{ id: comment.id, body: "Preservar comentário" }]);
      expect(after.events.filter(row => row.changes.includes("attachment_removed"))).toHaveLength(3);
      await deleteTask(creator, second.id, second.revision);
      await deleteTask(creator, task.id, task.revision);
    });
    it("exclui apenas tarefas autorizadas e remove seus registros dependentes", async () => {
      const task = await createTask(ctx(0), {
        title: "Tarefa para excluir",
        assigneeId: members[1]!,
        participantIds: [members[2]!],
      });
      const child = await createTask(ctx(0), { parentId: task.id, title: "Subtarefa para excluir" });
      const comment = await addTaskComment(ctx(0), task.id, "Comentário que será removido");
      await attachTaskFile(ctx(0), child.id, parseAttachment("notas.txt", Buffer.from("Teste")));
      const actor = (i: number) => ({ ...ctx(i), role: "member" });
      await expect(deleteTask(actor(2), task.id, task.revision)).rejects.toMatchObject({ status: 403 });
      await expect(deleteTask(actor(4), task.id, task.revision)).rejects.toMatchObject({ status: 404 });
      const readOnly = {
        ...actor(1),
        access: {
          memberId: members[1]!,
          confidential: false,
          policy: { scope: "all" as const, triage: true, modules: { tasks: "read" as const }, actions: [] },
        },
      };
      await expect(deleteTask(readOnly, task.id, task.revision)).rejects.toMatchObject({ status: 403 });

      const updated = await patchTask(ctx(0), task.id, { title: "Título atualizado", revision: task.revision });
      await expect(deleteTask(actor(1), task.id, task.revision)).rejects.toMatchObject({ status: 409 });
      await deleteTask(actor(1), task.id, updated.revision);

      await expect(taskDetails(ctx(0), task.id)).rejects.toMatchObject({ status: 404 });
      await expect(taskDetails(ctx(0), child.id)).rejects.toMatchObject({ status: 404 });
      const sql = getSql();
      expect(await sql`select id from crm_task_comment where id=${comment.id}`).toHaveLength(0);
      expect(await sql`select id from crm_task_attachment where task_id=${child.id}`).toHaveLength(0);
    });

    it("organiza uma tarefa compartilhada sem expor a lista de outra pessoa", async () => {
      const own = await createTaskList(ctx(0), "Trabalho"), personal = await createTaskList(ctx(1), "Pessoal");
      expect((await myTaskLists(ctx(1))).map(l => l.name)).toEqual(["Pessoal"]);
      await expect(createTaskList(ctx(0), "trabalho")).rejects.toMatchObject({status:409});
      const task = await createTask(ctx(0), {title:"Preparar orçamento", participantIds:[members[1]!], listId:own.id});
      expect(task.listName).toBe("Trabalho");
      expect((await taskDetails(ctx(1),task.id)).task.listName).toBeNull();
      await setMyTaskList(ctx(1), task.id, personal.id);
      await expect(setMyTaskList(ctx(1), task.id,own.id)).rejects.toMatchObject({status:422});
      await expect(setMyTaskList(ctx(4), task.id,own.id)).rejects.toMatchObject({status:404});
      expect((await taskDetails(ctx(0),task.id)).task.listName).toBe("Trabalho");
      expect((await listTasks(ctx(1),"shared")).items.find(t=>t.id===task.id)?.listName).toBe("Pessoal");
      const child=await createTask(ctx(0),{parentId:task.id,title:"Enviar proposta",assigneeId:members[1]!});
      expect((await taskDetails(ctx(1), child.id)).task.listName).toBe("Pessoal");
      await setMyTaskList(ctx(1),task.id,null);
      expect((await taskDetails(ctx(1), child.id)).task.listName).toBeNull();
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
    it("delega subtarefas, isola a principal e mantém lembrete e conclusão independentes", async () => {
      const parent = await createTask(ctx(0), {
        title: "Preparar lançamento", assigneeId: members[1], participantIds: [members[2]!],
      });
      const child = await createTask(ctx(1), {
        parentId: parent.id, title: "Revisar conteúdo", assigneeId: members[3],
        dueAt: "2026-12-10T12:00:00Z", reminderMinutes: 15,
      });
      expect((await listSubtasks(ctx(2), parent.id)).map(row => row.id)).toEqual([child.id]);
      expect((await taskDetails(ctx(0), child.id)).parent?.canManage).toBe(true);
      expect((await listTasks(ctx(3))).items.find(row=>row.id===child.id)?.reminderMinutes).toBe(15);
      const withParent = { includeParent: true };
      expect((await listTasks(ctx(1), "delegated", withParent)).items.find(row=>row.id===child.id)?.parentTitle)
        .toBe("Preparar lançamento");
      expect((await listTasks(ctx(2), "mine", withParent)).items.find(row=>row.id===child.id)?.parentTitle)
        .toBe("Preparar lançamento");
      expect((await listTasks(ctx(3), "mine", withParent)).items.find(row=>row.id===child.id)?.parentTitle)
        .toBeNull();
      expect((await taskDetails(ctx(3), child.id)).parent).toBeNull();
      await expect(taskDetails(ctx(3), parent.id)).rejects.toMatchObject({status:404});
      await expect(taskDetails(ctx(4), child.id)).rejects.toMatchObject({status:404});
      await expect(createTask(ctx(2), {parentId:parent.id,title:"Sem acesso"})).rejects.toMatchObject({status:403});
      await expect(createTask(ctx(3), {parentId:child.id,title:"Outro nível"})).rejects.toMatchObject({status:422});
      await expect(patchTask(ctx(1), parent.id, {revision:parent.revision,status:"done"})).rejects.toMatchObject({status:409});
      const completed = await patchTask(ctx(3), child.id, {revision:child.revision,status:"done"});
      expect(completed.status).toBe("done");
      expect((await taskDetails(ctx(1),parent.id)).task.status).toBe("open");
      await patchTask(ctx(1), parent.id, {revision:parent.revision,status:"done"});
      await expect(patchTask(ctx(3),child.id,{revision:completed.revision,status:"open"})).rejects.toMatchObject({status:409});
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
