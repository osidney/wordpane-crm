import { expect, it, vi } from "vitest";
import { review, type Agent, type Decision } from "@/lib/agent-team";
import { graphErrors, walkGraph, type Graph } from "@/lib/agent-graph";
import { storeDocument, readDocument } from "@/server/ai/team-document";
import { POST } from "@/app/api/inbox/agent-turn/route";

const { media, send, valid, lock, pause } = vi.hoisted(() => ({
  media: new Map<string, Buffer>(),
  send: vi.fn(async () => ({ messageId: "out" })),
  valid: vi.fn(),
  lock: vi.fn(),
  pause: vi.fn(),
}));
vi.mock("@/server/whatsapp/media", () => ({
  saveMediaFile: (org: string, key: string, data: Buffer) =>
    media.set(org + key, data),
  readMediaFile: (org: string, key: string) => media.get(org + key),
}));
vi.mock("@/server/ai/team-store", () => ({}));
vi.mock("@/server/ai/team-engine", () => ({ valid, notify: vi.fn() }));
vi.mock("@/server/ai/team-actions", () => ({ failureReason: () => "Falha" }));
vi.mock("@/server/inbox/send", () => ({ sendMediaMessage: send }));
vi.mock("@/server/inbox/pausa-manual", () => ({
  pausarIaTrasEnvioDeLaBandeja: pause,
}));
vi.mock("@/lib/db", () => ({
  getSql: () => Object.assign(lock, { json: JSON.stringify }),
}));
vi.mock("@/server/access/scope", () => ({ canReadConversation: () => true }));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: () => true }));
vi.mock("@/lib/api", () => ({
  withAuth: (f: (s: object, req: Request) => Response) => (req: Request) =>
    f({ organizationId: "org", userId: "me" }, req),
  parseBody: async (req: Request) => ({ ok: true, data: await req.json() }),
  apiError: (status: number) => new Response(null, { status }),
}));

const pdf = Buffer.from("%PDF-1.4\n%%EOF");
it("isola o arquivo por organização e valida tipo, nome e conteúdo", async () => {
  expect(
    await storeDocument("org", Buffer.from("falso"), "Teste.pdf"),
  ).toBeNull();
  expect(await storeDocument("org", pdf, "../Teste.pdf")).toBeNull();
  const doc = (await storeDocument("org", pdf, "Proposta março.pdf"))!;
  await expect(readDocument("outra", doc)).rejects.toThrow();
  await expect(readDocument("org", doc)).resolves.toMatchObject({ data: pdf });
  media.set("orgagent-pdf-" + doc.id, Buffer.from("alterado"));
  await expect(readDocument("org", doc)).rejects.toThrow();
});

it("respeita permissões do perfil e do destino e exige revisão mesmo no automático", () => {
  const document = { id: "a".repeat(64), name: "Plano.pdf" };
  const node = { type: "target" as const, id: "t", agent: "A", document };
  const graph: Graph = { entry: "t", nodes: [node] };
  const agent = { id: "A", permissions: ["attachPdf"] } as Agent;
  expect(graphErrors(graph, [agent])).toEqual([]);
  expect(graphErrors(graph, [{ id: "A", permissions: [] }])).not.toEqual([]);
  expect(
    graphErrors({ ...graph, nodes: [{ ...node, allowTools: [] }] }, [agent]),
  ).not.toEqual([]);
  const run = walkGraph(graph, {
    hour: 10,
    channel: "meta:1",
    text: "Olá",
    previous: "",
    funnel: "",
    stage: "",
  });
  const d: Decision = {
    mode: "auto",
    agent,
    reason: "",
    link: undefined,
    graphRun: { ...run, ruleId: "r" },
  };
  expect(
    review(d, { action: "none", reply: "Olá", detail: "", summary: "" }),
  ).toBe("pending");
});

it("só envia o PDF publicado com aprovação explícita, trava conquistada e canal válido", async () => {
  const document = (await storeDocument("org", pdf, "Plano.pdf"))!;
  const pending = {
    a: { permissions: ["attachPdf"] },
    c: { contact: "c", channel: "meta:123" },
    r: {
      state: "pending",
      conversation_id: "thread",
      result: { graphRun: { document } },
    },
  };
  const approve = () =>
    POST(
      new Request("http://localhost/api/inbox/agent-turn", {
        method: "POST",
        body: JSON.stringify({
          id: "turn",
          op: "sendDocument",
          reply: "Bom dia",
          document: { id: "fake" },
        }),
      }),
    );
  valid.mockResolvedValueOnce({ ...pending, c: { channel: "ig:42" } });
  expect((await approve()).status).toBe(403);
  valid.mockResolvedValue(pending);
  lock.mockResolvedValueOnce([]);
  expect((await approve()).status).toBe(409);
  lock.mockResolvedValue([{ id: "turn" }]);
  expect((await approve()).status).toBe(409);
  expect(send).not.toHaveBeenCalled();
  valid
    .mockResolvedValueOnce(pending)
    .mockResolvedValueOnce({
      ...pending,
      r: { ...pending.r, state: "sending", actor: "me" },
    });
  expect((await approve()).status).toBe(200);
  expect(send).toHaveBeenCalledExactlyOnceWith({
    organizationId: "org",
    conversationId: "thread",
    caption: "Bom dia",
    expectedMetaPhoneNumberId: "123",
    file: { data: pdf, mimeType: "application/pdf", fileName: "Plano.pdf" },
  });
  expect(pause).toHaveBeenCalledWith("org", "thread", "me", "out");
});
