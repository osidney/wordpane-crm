import { describe, expect, it } from "vitest";
import { occurrenceDates } from "@/lib/time/task-recurrence";

describe("calendário de tarefas recorrentes", () => {
  it("mantém o dia de referência quando fevereiro encurta a ocorrência mensal", () => {
    const anchor = new Date("2026-01-31T12:00:00Z");
    const rule = { frequency: "months", interval: 1, leadDays: 2 } as const;
    const feb = occurrenceDates(anchor, 1, rule, "America/Sao_Paulo");
    const mar = occurrenceDates(anchor, 2, rule, "America/Sao_Paulo");
    expect(feb.due.toISOString()).toBe("2026-02-28T12:00:00.000Z");
    expect(feb.create.toISOString()).toBe("2026-02-26T12:00:00.000Z");
    expect(mar.due.toISOString()).toBe("2026-03-31T12:00:00.000Z");
  });

  it("preserva o horário local ao atravessar a mudança para o horário de verão", () => {
    const anchor = new Date("2026-03-07T14:30:00Z");
    const rule = { frequency: "days", interval: 1, leadDays: 1 } as const;
    const dates = occurrenceDates(anchor, 1, rule, "America/New_York");
    expect(dates.due.toISOString()).toBe("2026-03-08T13:30:00.000Z");
    expect(dates.create.toISOString()).toBe("2026-03-07T14:30:00.000Z");
  });
});

it("pula os dias fora da seleção mantendo a hora local",()=>{
  const rule={frequency:"days",interval:1,leadDays:0,weekdays:[1,3,5]} as const;
  const actual=[1,2,3,4].map(i=>occurrenceDates(new Date("2026-01-02T12:00:00Z"),i,{...rule,weekdays:[...rule.weekdays]},"America/Sao_Paulo").due.toISOString().slice(0,10));
  expect(actual).toEqual(["2026-01-05","2026-01-07","2026-01-09","2026-01-12"]);
});
