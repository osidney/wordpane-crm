import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import { resetRateLimit } from "@/lib/rate-limit";

const fixtures = vi.hoisted(() => ({
  conversation: [] as unknown[],
  messages: [] as unknown[],
  profile: [] as unknown[],
  chatJson: vi.fn(),
  catalog: vi.fn(),
  freshSession: vi.fn(),
  where: vi.fn(),
}));

vi.mock("@/lib/ai", () => ({ chatJson: fixtures.chatJson }));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: fixtures.freshSession }));
vi.mock("@/server/bot/catalog", () => ({ agentCatalog: fixtures.catalog }));
vi.mock("@/lib/db", async importOriginal => {
  const db = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...db,
    getDb: () => ({
      select: () => ({
        from(table: unknown) {
          const rows = table === db.schema.conversation ? fixtures.conversation
            : table === db.schema.agentProfile ? fixtures.profile : fixtures.messages;
          const query = {
            leftJoin: () => query,
            innerJoin: () => query,
            orderBy: () => query,
            where: (clause: unknown) => { fixtures.where(clause); return query; },
            limit: async () => rows,
          };
          return query;
        },
      }),
    }),
  };
});

import { conversationCopilot } from "@/server/inbox/copilot";

const session = { organizationId: "org_test", userId: "u_test", role: "owner" } satisfies SessionContext;
const conversation = { archived: false, assigneeId: "m_1", aiEnabled: true, stageKind: "open", stageId: "inquiry" };
const incoming = { id: "msg_in", direction: "in", type: "text", text: "Quero um servidor de 2 GB." };
const outgoing = { id: "msg_out", direction: "out", type: "text", text: "Vou conferir as opções." };
const draft = "Posso ajudar com o servidor de 2 GB. Para que você pretende usá-lo?";
const generate = { action: "generate", mode: "reply" };

function invoke(body: unknown = generate, actor: SessionContext = session) {
  return conversationCopilot(actor, new Request("https://crm.example/api/conversations/cv_test/copilot", {
    method: "POST", body: JSON.stringify(body),
  }), { params: Promise.resolve({ id: "cv_test" }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimit();
  fixtures.conversation = [conversation];
  fixtures.messages = [outgoing, incoming];
  fixtures.profile = [{ playbook: { catalog: true }, tone: "Profissional" }];
  fixtures.chatJson.mockResolvedValue({ ok: true, data: { draft } });
  fixtures.catalog.mockResolvedValue("Servidor de 2 GB · R$ 90,00");
  fixtures.freshSession.mockResolvedValue(session);
});

describe("copiloto de atendimento", () => {
  it("usa contexto em ordem cronológica e retorna apenas rascunho e revisão", async () => {
    const result = await invoke();
    expect(result.status).toBe(200);
    const data = await result.json();
    expect(data).toStrictEqual({ draft, revision: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const [, prompts, opts] = fixtures.chatJson.mock.calls[0]!;
    expect(opts.organizationId).toBe("org_test");
    const input = JSON.parse(prompts[1].content);
    expect(input.history.map(({ text }: { text: string }) => text)).toEqual([incoming.text, outgoing.text]);
    expect(input.catalog).toContain("Servidor de 2 GB");
    expect(fixtures.catalog).toHaveBeenCalledWith("org_test", true);
    const dialect = new PgDialect();
    for (const [clause] of fixtures.where.mock.calls) {
      expect(dialect.sqlToQuery(clause).params).toContain("org_test");
    }
    const apply = await invoke({ action: "validate", mode: "reply", revision: data.revision });
    expect(apply.status).toBe(200);
    expect(fixtures.chatJson).toHaveBeenCalledTimes(1);
  });

  it("bloqueia quem não pode operar e conversas fora do escopo", async () => {
    const restricted = { ...session, role: "member", access: { memberId: "m_1", policy: {
      scope: "mine", triage: false, actions: [], modules: { inbox: "read" },
    }, confidential: false } } satisfies SessionContext;
    expect((await invoke(generate, restricted)).status).toBe(403);
    fixtures.conversation = [];
    expect((await invoke()).status).toBe(404);
    expect(fixtures.chatJson).not.toHaveBeenCalled();
  });

  it("evita retomada quando o cliente já respondeu ou a negociação terminou", async () => {
    const followUp = { action: "generate", mode: "follow-up" };
    fixtures.messages = [incoming, outgoing];
    expect((await invoke(followUp)).status).toBe(409);
    fixtures.messages = [outgoing, incoming];
    fixtures.conversation = [{ ...conversation, stageKind: "won" }];
    expect((await invoke(followUp)).status).toBe(409);
    expect(fixtures.chatJson).not.toHaveBeenCalled();
  });

  it("invalida o rascunho se a equipe assume durante a geração", async () => {
    fixtures.chatJson.mockImplementationOnce(async () => {
      fixtures.conversation = [{ ...conversation, assigneeId: "m_2" }];
      return { ok: true, data: { draft } };
    });
    const result = await invoke();
    expect(result.status).toBe(409);
    expect((await result.json()).error.code).toBe("context_changed");
  });

  it("rejeita aplicação de uma retomada se uma nova mensagem chegou", async () => {
    const result = await invoke({ action: "generate", mode: "follow-up" });
    const { revision } = await result.json();
    fixtures.messages = [{ ...incoming, id: "new_message" }, outgoing, incoming];
    const apply = await invoke({ action: "validate", mode: "follow-up", revision });
    expect(apply.status).toBe(409);
  });

  it("orienta a configurar o provedor sem divulgar sua resposta ou credenciais", async () => {
    fixtures.chatJson.mockResolvedValueOnce({ ok: false, error: "not_configured", detail: "private provider details" });
    const result = await invoke();
    expect(result.status).toBe(409);
    const data = await result.json();
    expect(data.error.message).toContain("Configurações");
    expect(JSON.stringify(data)).not.toContain("private provider details");
  });
});
