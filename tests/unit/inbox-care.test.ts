import { expect, it } from "vitest";
import { attendant, author, type CareDirectory } from "@/lib/inbox-care";
import type { ConversationDto, MessageDto } from "@/lib/types";

const c = { id: "x", aiEnabled: true } as ConversationDto;
const turn = {
  agent: "lia",
  at: "2026-01-01",
  mode: "auto",
  state: "sent",
  fresh: true,
};
const care: CareDirectory = {
  agents: { lia: { name: "Lia", template: "lia" } },
  turns: { x: turn },
};
const owner = { name: "Rita", photo: "avatar" };
it("distingue o último envio automático do responsável e de uma sugestão", () => {
  expect(attendant(c, owner, care)).toMatchObject({
    name: "Lia",
    template: "lia",
    kind: "IA · última resposta",
  });
  expect(
    attendant(c, owner, {
      ...care,
      turns: { x: { ...turn, state: "pending" } },
    }).kind,
  ).toBe("Aguardando aprovação");
  expect(
    attendant(c, owner, { ...care, turns: { x: { ...turn, mode: "observe" } } })
      .name,
  ).toBe("Rita");
  expect(
    attendant(c, owner, {
      ...care,
      turns: { x: { ...turn, state: "human", fresh: false } },
    }).kind,
  ).toBe("Responsável");
});
it("preserva identificação humana nos grupos, nas pausas e no encerramento", () => {
  for (const patch of [
    { group: true },
    { handoffAt: "agora" },
    { aiEnabled: false },
    { archived: true },
  ]) {
    expect(attendant({ ...c, ...patch }, owner, care)).toMatchObject(owner);
  }
  expect(attendant({ ...c, handoffAt: "agora" }, undefined, care).kind).toBe(
    "Aguardando humano",
  );
});
it("não atribui mensagem sem autor ao responsável e mantém o nome histórico", () => {
  const m = { direction: "out", origin: "operator" } as MessageDto;
  expect(author(m, { id: owner }, care)).toBeUndefined();
  expect(author({ ...m, operatorId: "id" }, { id: owner }, care)).toMatchObject(
    owner,
  );
  expect(
    author({ ...m, direction: "in", operatorId: "id" }, { id: owner }, care),
  ).toBeUndefined();
  expect(
    author(
      {
        ...m,
        aiGenerated: true,
        agentTrace: {
          agentId: "lia",
          agent: "Nome anterior",
          profile: "1",
          model: "m",
        },
      },
      {},
      care,
    ),
  ).toMatchObject({ name: "Nome anterior", template: "lia" });
});
