import { describe, expect, it } from "vitest";
import { whatsappNumbers } from "@/server/inbox/whatsapp-number";

describe("Número do WhatsApp", () => {
  it("usa a mesma chave para iniciar e receber com ou sem o nono dígito", () => {
    const numbers = ["5551991234567", "555191234567"];
    for (const number of numbers) expect(whatsappNumbers(number)).toEqual(numbers);
  });

  it.each(["555132345678", "5551932345678", "14155550123", "555191234567@g.us", "555191234567@lid"])(
    "não cria variantes para %s", number => expect(whatsappNumbers(number)).toEqual([number]),
  );
});
