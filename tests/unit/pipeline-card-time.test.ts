import { describe, expect, it } from "vitest";
import { cardActivity, cardDeadline } from "@/components/pipeline/card-time";

describe("datas nos cards do funil de vendas", () => {
  const now = new Date(2026, 11, 31, 12).getTime();
  const date = (day: number, hour: number, minute = 0) =>
    new Date(2026, 11, day, hour, minute).toISOString();

  it("usa o dia local para prazos inclusive na virada de ano", () => {
    expect(cardDeadline(date(30, 16), now)).toBe("Ontem, 16h");
    expect(cardDeadline(date(31, 14, 30), now)).toBe("Hoje, 14h30");
    expect(cardDeadline(date(32, 9), now)).toBe("Amanhã, 9h");
    expect(cardDeadline(date(33, 9), now)).toContain("2027");
  });

  it("distingue a última interação recente de uma mensagem de ontem", () => {
    expect(cardActivity(date(31, 12), now)).toBe("agora");
    expect(cardActivity(date(31, 11, 48), now)).toBe("há 12 min");
    expect(cardActivity(date(31, 9), now)).toBe("há 3 h");
    expect(cardActivity(date(30, 15, 40), now)).toBe("ontem, 15h40");
    expect(cardActivity(date(13, 9, 5), now)).toBe("13/12 09:05");
    const previous = new Date(2025, 11, 13, 9, 5).toISOString();
    expect(cardActivity(previous, now)).toBe("13/12/2025 09:05");
  });
});
