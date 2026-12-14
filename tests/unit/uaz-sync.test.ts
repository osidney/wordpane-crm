import { expect, it } from "vitest";
import { defaultSync, syncPolicy } from "@/lib/uaz-sync";
import { inboundUaz } from "@/server/uazapi/webhook";

it("não aceita comandos iguais, vazios ou multilinha", () => {
  expect(syncPolicy.parse(defaultSync).mode).toBe("full");
  for (const stop of ["  🚀🚀 ", "", "  ", "pausar\nagora"]) {
    expect(syncPolicy.safeParse({ ...defaultSync, stop }).success).toBe(false);
  }
});

it("só identifica texto manual com confirmação do provedor", () => {
  const raw = {
    messageid: "m1", chatid: "5511983342233@s.whatsapp.net",
    messageTimestamp: Date.now(), text: "🚀🚀", fromMe: true,
    messageType: "Conversation", wasSentByApi: false,
  };
  expect(inboundUaz("qa", raw)?.deviceText).toBe(true);
  for (const change of [
    { fromMe: false }, { wasSentByApi: true }, { wasSentByApi: undefined },
    { messageType: "ImageMessage" }, { messageType: "ButtonsResponseMessage" },
  ]) {
    expect(inboundUaz("qa", { ...raw, ...change })?.deviceText).toBe(false);
  }
});
