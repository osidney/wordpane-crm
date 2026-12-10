import { expect, it } from "vitest";
import { displayGroupText, groupMentionPayload, groupMentionToken } from "@/lib/whatsapp-group-mentions";
import { parseGroupParticipants } from "@/server/uazapi/group-participants";

it("combina perfis e identificadores do mesmo participante sem inferir nomes", () => {
  expect(parseGroupParticipants({
    Participants: [
      { JID: "259205722321028@lid", PhoneNumber: "5511999990000@s.whatsapp.net" },
      { JID: "2211999990000@lid" },
    ],
    participant_profiles: [{ lid: "259205722321028@lid", display_name: "João Silva" }],
  })).toEqual([
    { id: "5511999990000@s.whatsapp.net", aliases: ["259205722321028@lid", "5511999990000@s.whatsapp.net"], name: "João Silva" },
    { id: "2211999990000@lid", aliases: ["2211999990000@lid"], name: null },
  ]);
});

it("resolve menções de telefone e LID apenas na visualização do grupo", () => {
  const text = "Valeu @259205722321028, fale com teste@123456.com e @5511900000000.";
  expect(displayGroupText(text, new Map([["259205722321028", "João Silva"]])))
    .toBe("Valeu @João Silva, fale com teste@123456.com e @Participante.");
  expect(displayGroupText(text)).toBe(text);
});

it("usa a seleção na posição do cursor e só converte nomes selecionados", () => {
  expect(groupMentionToken("Olá @jo e boa tarde", 7)).toMatchObject({ start: 4, end: 7, query: "jo" });
  expect(groupMentionToken("email@jo", 8)).toBeNull();
  expect(groupMentionPayload("Valeu @João (SP)! @João (SP) @Ana", [{ id: "259205722321028@lid", label: "João (SP)" }]))
    .toEqual({ text: "Valeu @259205722321028! @259205722321028 @Ana", mentions: "259205722321028" });
});
