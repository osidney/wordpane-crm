import { describe, it, expect } from "vitest";
import {
  conflicts,
  calendarDays,
  interval,
  moveDates,
  quadrant,
} from "@/components/tasks/views/planning";
import type { Task } from "@/components/tasks/model";
import type { Entry } from "@/components/tasks/timeline";
const tz = "America/Sao_Paulo";
const task = {
  startAt: "2028-02-28T12:00:00Z",
  dueAt: "2028-03-01T19:00:00Z",
  priority: 3,
} as Task;
describe("Planejamento de tarefas", () => {
  it("inclui ano bissexto e semanas completas", () => {
    const month = calendarDays("2028-02-22", "month");
    expect(month).toContain("2028-02-29");
    expect(month.length % 7).toBe(0);
    expect(calendarDays("2027-01-01", "week")).toHaveLength(7);
    expect(calendarDays("2026-12-31", "day")).toEqual(["2026-12-31"]);
  });
  it("move prazo preservando hora e extensão", () => {
    expect(moveDates(task, "2028-03-04", tz)).toEqual({
      startAt: "2028-03-02T12:00:00.000Z",
      dueAt: "2028-03-04T19:00:00.000Z",
    });
    expect(moveDates(task, "2028-03-05", tz, "start")).toBeNull();
    expect(moveDates(task, "2028-02-25", tz, "end")).toBeNull();
    expect(moveDates(task, "2028-02-29", tz, "start")?.dueAt).toBe(task.dueAt);
  });
  it("distingue importância e urgência sem inventar prazo", () => {
    expect(quadrant({ task, day: "2027-01-01" } as Entry, "2027-01-02")).toBe(
      0,
    );
    expect(quadrant({ task, day: "" } as Entry, "2027-01-02")).toBe(1);
    expect(quadrant({ day: "2027-01-02" } as Entry, "2027-01-02")).toBe(2);
    expect(quadrant({ day: "2028-01-02" } as Entry, "2027-01-02")).toBe(3);
    expect(interval({ task, day: "" } as Entry, tz)).toEqual({
      start: "2028-02-28",
      end: "2028-02-28",
    });
  });
  it("respeita trocas de fuso e recusa horário inexistente", () => {
    expect(
      moveDates(
        { ...task, startAt: null, dueAt: "2026-03-06T07:30:00Z" },
        "2026-03-08",
        "America/New_York",
      ),
    ).toBeNull();
  });
});

it("avisa sobreposição do corresponsável, excluindo intervalos adjacentes e concluídos", () => {
  const base = { ...task, id: "a", assigneeId: "1", coassigneeIds: ["2"] };
  expect(
    [
      ...conflicts([
        base,
        { ...task, id: "b", assigneeId: "2" },
        { ...task, id: "d", assigneeId: "2", status: "done" },
        {
          ...task,
          id: "e",
          assigneeId: "2",
          startAt: base.dueAt,
          dueAt: "2028-03-02T20:00:00Z",
        },
      ]),
    ].sort(),
  ).toEqual(["a", "b"]);
});
