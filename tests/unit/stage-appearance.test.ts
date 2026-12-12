import { describe, expect, it } from "vitest";
import { z } from "zod";
import { stageAppearanceFields } from "@/server/http/stage-appearance";
import { stageEmojis } from "@/lib/stage-appearance";

const input = z.object(stageAppearanceFields);
describe("Aparência das etapas", () => {
  it("aceita todas as sugestões e emojis compostos", () => {
    for (const emoji of [...stageEmojis, "👩🏽‍💻", "🇧🇷", "1️⃣"]) {
      expect(input.safeParse({ emoji, color: "#0AbC19" }).success).toBe(true);
    }
  });
  it("preserva a aparência em edições parciais e permite restaurar", () => {
    expect(input.parse({})).toEqual({});
    expect(input.parse({ color: null, emoji: null })).toEqual({ color: null, emoji: null });
  });
  it("recusa textos, múltiplos emojis e valores de CSS fora do padrão hexadecimal", () => {
    for (const value of [{ emoji: "Teste" }, { emoji: "🎯🎯" }, { color: "red" }, { color: "#123456;" }]) {
      expect(input.safeParse(value).success).toBe(false);
    }
  });
});
