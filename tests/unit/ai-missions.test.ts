import { afterAll, expect, it, vi } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import {
  missionCommand,
  missionPermission,
  type MissionPlan,
} from "@/lib/ai-missions";
import { processMissions, runMission } from "@/server/ai/missions";
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", async () => ({
  getSql: () => db,
  getDb: () => drizzle(db),
  schema: await import("@/lib/db/schema"),
}));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
const plan: MissionPlan = {
  area: "productivity",
  goal: "Priorizar tarefas em atraso",
  mode: "copilot",
  permissions: {
    assign: "block",
    followup: "block",
    priority: "auto",
    stage: "ask",
    task: "block",
  },
  from: 0,
  until: 24,
  deadline: "2099-12-31",
  limit: 1,
  target: 3,
  budget: 0,
};
it("isola as ações permitidas e mantém as revisões manuais", () => {
  expect(missionPermission(plan, "priority")).toBe("pending");
  expect(missionPermission({ ...plan, mode: "auto" }, "priority")).toBe("auto");
  expect(missionPermission({ ...plan, mode: "auto" }, "stage")).toBe("pending");
  expect(missionPermission({ ...plan, mode: "auto" }, "task")).toBe("blocked");
  expect(missionPermission({ ...plan, mode: "auto" }, "review")).toBe(
    "observed",
  );
  expect(missionPermission({ ...plan, mode: "observe" }, "priority")).toBe(
    "observed",
  );
});
it("recusa comandos forjados, horários inválidos e permissões incompletas", () => {
  for (const p of [
    { limit: 0 },
    { from: 12, until: 11 },
    { permissions: { priority: "auto" } },
    { deadline: "2026-02-31" },
    { action: "send" },
  ]) {
    expect(
      missionCommand.safeParse({ op: "create", plan: { ...plan, ...p } })
        .success,
    ).toBe(false);
  }
  expect(
    missionCommand.safeParse({
      op: "approve",
      id: crypto.randomUUID(),
      action: "stage",
    }).success,
  ).toBe(false);
});
const url = process.env.MISSIONS_QA_DATABASE || "";
afterAll(async () => {
  if (db) await db.end();
});
it.skipIf(!url)(
  "executa decisões reais numa cópia descartável com duas tarefas atrasadas e bloqueia duplicação, acesso cruzado e limites",
  async () => {
    const parsed = new URL(url);
    if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/qa_missions")
      throw Error("Apenas a cópia local de QA");
    db = postgres(url);
    const [o] =
      await db`select organization_id,user_id from member where role='owner' and not team_invitation_pending limit 1`;
    const s = {
      organizationId: o!.organization_id,
      userId: o!.user_id,
      role: "owner",
    };
    const org = s.organizationId;
    const reset = async () => {
      await db`delete from ai_mission where organization_id=${org}`;
      await db`delete from ai_mission_control where organization_id=${org}`;
    };
    await reset();
    try {
      await expect(
        runMission({ ...s, role: "member" }, { op: "load" }),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        runMission({ ...s, organizationId: "other" }, { op: "load" }),
      ).rejects.toMatchObject({ status: 403 });
      const preview = await runMission(s, { op: "preview", plan });
      expect(preview.missions).toHaveLength(0);
      expect(
        preview.preview!.filter((d) => d.action === "priority").length,
      ).toBeGreaterThan(1);
      expect(
        (
          await runMission(s, {
            op: "preview",
            plan: { ...plan, scope: "inexistente__missao" },
          })
        ).preview,
      ).toEqual([]);
      await expect(
        runMission(s, {
          op: "create",
          plan: { ...plan, deadline: "2000-01-01" },
        }),
      ).rejects.toThrow(/prazo/);
      const created = await runMission(s, { op: "create", plan });
      const m = created.missions[0]!;
      await runMission(s, { op: "pause", paused: true });
      await processMissions();
      expect((await runMission(s, { op: "load" })).decisions).toHaveLength(0);
      await runMission(s, { op: "pause", paused: false });
      await Promise.all([processMissions(), processMissions()]);
      const state = await runMission(s, { op: "load" });
      const actions = state.decisions.filter((d) => d.state === "pending");
      expect(actions.length).toBeGreaterThan(1);
      const id = actions[0]!.id;
      await db`insert into autonomy_control(organization_id,paused) values(${org},true) on conflict(organization_id) do update set paused=true`;
      await expect(runMission(s, { op: "approve", id })).rejects.toThrow(
        /pausada/,
      );
      await db`update autonomy_control set paused=false where organization_id=${org}`;
      const results = await Promise.allSettled([
        runMission(s, { op: "approve", id }),
        runMission(s, { op: "approve", id }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      await expect(
        runMission(s, { op: "approve", id: actions[1]!.id }),
      ).rejects.toThrow(/Limite/);
      expect(
        (await runMission(s, { op: "undo", id })).decisions.find(
          (d) => d.id === id,
        )?.state,
      ).toBe("undone");
      await runMission(s, {
        op: "toggle",
        id: m.id,
        revision: 1,
        active: false,
      });
      await expect(
        runMission(s, { op: "update", id: m.id, revision: 1, plan }),
      ).rejects.toThrow(/alterada/);
      await expect(
        runMission(s, { op: "approve", id: actions[1]!.id }),
      ).rejects.toThrow(/pausada/);
      await runMission(s, {
        op: "update",
        id: m.id,
        revision: 2,
        plan: { ...plan, mode: "observe" },
      });
      await expect(
        runMission(s, { op: "approve", id: actions[1]!.id }),
      ).rejects.toThrow(/tratada/);
      await reset();
      await db`insert into agent_usage(organization_id,id,agent,channel,kind,provider,model,estimate) values(${org},'qa-mission','qa','qa','qa','qa','qa',5) on conflict do nothing`;
      await runMission(s, { op: "create", plan: { ...plan, budget: 1 } });
      const gated = await runMission(s, { op: "scan" });
      expect(gated.spendCents).toBeGreaterThanOrEqual(500);
      await expect(
        runMission(s, {
          op: "approve",
          id: gated.decisions.find((d) => d.state === "pending")!.id,
        }),
      ).rejects.toThrow(/Teto/);
      await reset();
      await runMission(s, { op: "create", plan: { ...plan, mode: "auto" } });
      await processMissions();
      const auto = await runMission(s, { op: "scan" });
      expect(auto.missions[0]!.completed).toBe(1);
      const done = auto.decisions.find((d) => d.state === "done")!;
      const [linked] =
        await db`select count(*)::int n from management_item where organization_id=${org} and status='resolved' and note like 'Executada pela missão%'`;
      expect(linked!.n).toBeGreaterThan(0);
      await runMission(s, { op: "undo", id: done.id });
    } finally {
      await db`delete from agent_usage where organization_id=${org} and id='qa-mission'`;
      await reset();
    }
  },
  30000,
);
