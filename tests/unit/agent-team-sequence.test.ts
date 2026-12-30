import { it, expect, vi } from "vitest";
import type { EventoDespacho } from "@/server/brains/contract";
import { context, save } from "@/server/ai/team-store";
import postgres from "postgres";
import {
  type Agent,
  type Output,
  type Decision,
  outputSchema,
  review,
} from "@/lib/agent-team";
import {
  canApplyPlan,
  executePlan,
  failureReason,
} from "@/server/ai/team-actions";
import { POST } from "@/app/api/inbox/agent-turn/route";
import { TaskError } from "@/server/tasks/model";
const { send, task, qualify, current, session } = vi.hoisted(() => ({
  send: vi.fn(),
  task: vi.fn(),
  qualify: vi.fn(async () => true),
  current: vi.fn(),
  session: {
    organizationId: crypto.randomUUID(),
    userId: crypto.randomUUID(),
    role: "owner",
  },
}));
vi.mock("@/server/inbox/send", () => ({ sendText: send }));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/uazapi/settings", () => ({ uazEnabled: () => true }));
vi.mock("@/server/bot/catalog", () => ({ loadAgentCatalog: async () => null }));
vi.mock("@/lib/ai", () => ({
  chatJson: async () => ({ ok: true, data: out }),
}));
vi.mock("@/server/tasks/service", () => ({ createTask: task }));
vi.mock("@/server/bot/ficha", () => ({ upsertFicha: qualify }));
vi.mock("@/server/ai/team-engine", () => ({ valid: current, notify: vi.fn() }));
vi.mock("@/lib/api", () => ({
  withAuth: (f: (s: typeof session, r: Request) => Response) => (r: Request) =>
    f(session, r),
  parseBody: async (r: Request) => ({ ok: true, data: await r.json() }),
  apiError: (status: number, code: string, message: string) =>
    Response.json({ code, message }, { status }),
}));

const agent: Agent = {
  id: "a",
  name: "Lia",
  enabled: true,
  model: "",
  role: "Vendas",
  tone: "",
  instructions: "",
  knowledge: "",
  cost: 0,
  permissions: ["qualify", "task", "stage"],
  policy: { sequence: true, automatic: ["qualify", "task"] },
};
const d: Decision = { agent, mode: "auto", reason: "", link: undefined };
const first = { action: "qualify", detail: "Curso de inglês" } as const;
const second = { action: "task", detail: "Retornar amanhã" } as const;
const out: Output = {
  ...first,
  reply: "Tudo bem",
  summary: "Pediu informações",
  plan: [first, second],
};

it("valida o plano por inteiro e recusa ações conflitantes, isoladas ou repetidas", () => {
  expect(outputSchema.safeParse(out).success).toBe(true);
  for (const plan of [
    [first],
    [first, first],
    [first, { ...second, detail: " " }],
    [first, { ...second, extra: 1 }],
    [first, { ...second, action: "booking" }],
    [first, { ...second, action: "billing" }],
    [first, { ...second, action: "stage" }, second],
    [first, { ...second, action: "discount" }, { ...second, action: "offer" }],
    [second, first],
  ]) {
    expect(outputSchema.safeParse({ ...out, plan }).success).toBe(false);
  }
});
it("só automatiza com autorização conjunta de todos os passos", () => {
  expect(review(d, out)).toBe("sending");
  expect(review({ ...d, mode: "observe" }, out)).toBe("observed");
  expect(review({ ...d, mode: "copilot" }, out)).toBe("pending");
  expect(
    review(
      {
        ...d,
        agent: { ...agent, policy: { sequence: true, automatic: ["qualify"] } },
      },
      out,
    ),
  ).toBe("pending");
  expect(canApplyPlan(session, { ...agent, policy: {} }, out)).toBe(false);
  expect(
    canApplyPlan(session, { ...agent, permissions: ["qualify"] }, out),
  ).toBe(false);
  expect(
    canApplyPlan(
      {
        ...session,
        role: "member",
        access: {
          memberId: "m",
          confidential: false,
          policy: {
            scope: "all",
            triage: true,
            modules: { contacts: "operate", tasks: "read" },
            actions: [],
          },
        },
      },
      agent,
      out,
    ),
  ).toBe(false);
});

const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "uma aprovação efetua o plano uma única vez, preserva parciais e revalida intervenção humana",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Use banco de teste local");
    const pg = postgres(url, { max: 2 });
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    const org = session.organizationId,
      user = session.userId,
      id = crypto.randomUUID();
    db.__wordpanecrmSql = pg;
    try {
      await pg`insert into organization(id,name) values(${org},'Teste')`;
      await pg`insert into settings_module(organization_id,module) values(${org},'tasks') on conflict do nothing`;
      await pg`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.invalid"})`;
      await pg`insert into contact(wa_identity,id,organization_id,name) values('1234',${id},${org},'Teste')`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      async function create(state = "pending") {
        const mid = crypto.randomUUID();
        await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${mid},${org},${id},'in','Olá')`;
        await pg`insert into agent_turn(organization_id,id,revision,conversation_id,message_id,agent,mode,stage,channel,reason,state,result) values(${org},${mid},1,${id},${mid},'a','auto','','wa','Teste',${state},${pg.json(out)})`;
        return mid;
      }
      async function read(mid: string) {
        const [row] =
          await pg`select * from agent_turn where organization_id=${org} and id=${mid}`;
        return row!;
      }
      current.mockImplementation(async (_org: string, mid: string) => ({
        r: await read(mid),
        c: { contact: id },
        a: agent,
      }));
      const apply = (mid: string) =>
        POST(
          new Request("http://localhost/api/inbox/agent-turn", {
            method: "POST",
            body: JSON.stringify({ id: mid, op: "apply" }),
          }),
        );
      const one = await create();
      expect(
        (await Promise.all([apply(one), apply(one)]))
          .map((r) => r.status)
          .sort(),
      ).toEqual([200, 409]);
      expect(task).toHaveBeenCalledOnce();
      expect(qualify).toHaveBeenCalledOnce();
      expect(await read(one)).toMatchObject({
        state: "approved",
        result: { completed: 2, executed: true },
      });
      const two = await create();
      task.mockRejectedValueOnce(Error("falha"));
      expect((await apply(two)).status).toBe(409);
      expect(await read(two)).toMatchObject({
        state: "failed",
        result: { completed: 1, started: 2, executed: false },
      });
      expect((await read(two)).reason).toContain("1 de 2");
      expect((await apply(two)).status).toBe(409);
      expect(task).toHaveBeenCalledTimes(2);
      expect(qualify).toHaveBeenCalledTimes(2);
      const three = await create("thinking");
      const check = vi
        .fn()
        .mockResolvedValueOnce(await current(org, three))
        .mockResolvedValueOnce(null);
      await expect(
        executePlan(session, three, id, id, agent, out, "thinking", check),
      ).rejects.toThrow("stale");
      await expect(
        executePlan(session, three, id, id, agent, out, "thinking", () =>
          current(org, three),
        ),
      ).rejects.toThrow("claimed");
      expect(await failureReason(org, three)).toContain("1 de 2");
      expect(task).toHaveBeenCalledTimes(2);
      expect(qualify).toHaveBeenCalledTimes(3);
      await pg`insert into member(id,organization_id,user_id,role) values(${user},${org},${user},'owner')`;
      await pg`insert into agent_profile(id,organization_id,enabled) values(${id},${org},true)`;
      await pg`insert into uazapi_credentials(organization_id,base_url,instance_id,instance_name,token_cipher,token_iv,token_tag,connected) values(${org},'https://example.invalid',${id},'Teste','x','x','x',true)`;
      const info = await context(org, id);
      expect(info?.live).toBe(true);
      const team = {
        enabled: true,
        channels: { [info!.channel]: "auto" as const },
        agents: [agent],
        links: [],
        rules: [
          {
            id: "rule",
            agent: agent.id,
            enabled: true,
            priority: 1,
            from: 0,
            until: 24,
            channel: "",
            stage: "",
            funnel: "",
            keywords: "",
          },
        ],
      };
      expect(await save(org, user, 0, team)).toBe(true);
      const { handleTeam } = await vi.importActual<
        typeof import("@/server/ai/team-engine")
      >("@/server/ai/team-engine");
      async function dispatch() {
        const mid = crypto.randomUUID();
        await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${mid},${org},${id},'in','Olá')`;
        const event = {
          organization: { id: org },
          conversation: { id },
          dispatchId: mid,
          messages: [{ id: mid, text: "Olá" }],
        } as EventoDespacho;
        await Promise.all([
          handleTeam(event, team, 1),
          handleTeam(event, team, 1),
        ]);
        return read(mid);
      }
      expect(await dispatch()).toMatchObject({
        state: "sent",
        result: { completed: 2, executed: true },
      });
      expect(send).toHaveBeenCalledOnce();
      task.mockRejectedValueOnce(Error("falha"));
      expect(await dispatch()).toMatchObject({
        state: "failed",
        result: { started: 2, completed: 1 },
      });
      expect(send).toHaveBeenCalledOnce();
      expect(task).toHaveBeenCalledTimes(4);
      expect(qualify).toHaveBeenCalledTimes(5);
      task.mockRejectedValueOnce(new TaskError(422, "Falha de validação local"));
      expect(await dispatch()).toMatchObject({
        state: "sent",
        result: { completed: 1, executed: false, actionIssue: { code: "task_invalid" } },
      });
      expect(send).toHaveBeenCalledTimes(2);
      task.mockRejectedValueOnce(new TaskError(403, "Sem permissão"));
      expect(await dispatch()).toMatchObject({ state: "failed" });
      expect(send).toHaveBeenCalledTimes(2);
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${user}`;
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
);
