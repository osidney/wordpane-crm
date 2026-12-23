import { describe, expect, it } from "vitest";
import { routineGroups, pendingTask, timeline, type Entry } from "@/components/tasks/timeline";
import type { Task } from "@/components/tasks/model";

function task(id: string, day: string, parentId?: string, done = false): Task {
  return {
    id, title: id, parentId, parentTitle: parentId, status: done ? "done" : "open",
    dueAt: day || null, createdAt: day, updatedAt: day, completedAt: done ? day : null,
    assigneeId: null, creatorId: null, description: "", participantIds: [], links: [],
    reminderMinutes: null, revision: 1,
  };
}
function row(t: Task): Entry {
  return { key:t.id, kind:"task", task:t, title:t.title, detail:"", day:t.dueAt || "",
    iso:t.dueAt, allDay:false, done:t.status==="done" };
}
const tasks = [
  task("Sem prazo",""), task("Cobrar","2026-12-15"), task("Revisar","2026-12-14","Cobrar"),
  task("Boleto","2026-12-13","Cobrar"), task("Contrato","2026-12-12","Cobrar",true),
  task("Enviar","2026-12-10",undefined,true),
];
const all = tasks.map(row).filter(pendingTask);
const dayOf = (e:Entry) => e.day;
describe("Lista de tarefas", () => {
  it("exclui concluídas da lista e do contador, mantendo o progresso", () => {
    expect(all).toHaveLength(4);
    const days = timeline(all, tasks, false, dayOf);
    expect([...days.keys()]).toEqual(["2026-12-13",""]);
    const group = days.get("2026-12-13")![0]!;
    expect(group.root?.title).toBe("Cobrar");
    expect(group.children.map(c=>c.title)).toEqual(["Boleto","Revisar"]);
    expect([group.completed,group.total]).toEqual([1,3]);
  });
  it("mostra a referência à principal sem somá-la em um filtro de subtarefas", () => {
    const rows = timeline(all.filter(t=>t.title==="Revisar"), tasks, false, dayOf);
    expect(rows.get("2026-12-14")![0]).toMatchObject({title:"Cobrar",completed:1});
  });
  it("mantém o histórico separado por conclusão, com a referência da principal", () => {
    const history = timeline(tasks.map(row).filter(e=>e.done),tasks,true,dayOf);
    expect([...history.keys()]).toEqual(["2026-12-12","2026-12-10"]);
    expect(history.get("2026-12-12")![0]!.children[0]!.title).toBe("Contrato");
  });
  it("não revela o vínculo quando a principal não está acessível", () => {
    const child = {...task("Restrita","","privada"),parentTitle:null};
    const days = timeline([row(child)], [child],false,dayOf);
    expect(days.get("")![0]!.key).toBe("Restrita");
  });
});

it("agrupa por prazo sem duplicar a família nem reexibir concluídas", () => {
  const data = [...tasks, task("Preparar","2026-12-11"), task("Hoje","2026-12-14"),task("Depois","2026-12-19")];
  const grouped = routineGroups(timeline(data.map(row).filter(pendingTask),data,false,dayOf),"2026-12-14");
  expect([...grouped.keys()]).toEqual(["Atrasadas","Hoje","Próximos dias","Sem prazo"]);
  expect(grouped.get("Atrasadas")?.map(f=>f.title)).toEqual(["Preparar","Cobrar"]);
  expect(grouped.get("Atrasadas")?.[1]?.children.map(e=>e.key)).toEqual(["Boleto","Revisar"]);
  expect(grouped.get("Próximos dias")?.map(f=>f.title)).toEqual(["Depois"]);
});
