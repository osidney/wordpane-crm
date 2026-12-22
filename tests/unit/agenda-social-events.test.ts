// AGENDA_SOCIAL_POSTGRES=1 DATABASE_URL=... vitest run tests/unit/agenda-social-events.test.ts
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { socialEvents } from "@/server/agenda/social-events";
import { getSql } from "@/lib/db";
import type { UnifiedInput } from "@/server/agenda/unified-types";

vi.mock("@/server/marketing/access", () => ({
  marketingOwner: async () => input.viewer,
}));
vi.mock("@/server/marketing/post-automation", () => ({
  automationContext: async () => null,
}));

const org = randomUUID(),
  user = randomUUID(),
  memberId = randomUUID();
const input: UnifiedInput = {
  org,
  viewer: { organizationId: org, role: "owner", userId: user },
  team: false,
  memberId,
  modules: new Set(["marketing"]),
  timezone: "America/Sao_Paulo",
  start: new Date("2026-05-01T03:00:00Z"),
  end: new Date("2026-05-02T03:00:00Z"),
};
it("não consulta publicações nem gestão de outra organização ou com perfil não autorizado", async () => {
  expect(await socialEvents({ ...input, org: randomUUID() })).toEqual([]);
  expect(
    await socialEvents({
      ...input,
      viewer: { ...input.viewer, role: "admin" },
    }),
  ).toEqual([]);
});

it.runIf(process.env.AGENDA_SOCIAL_POSTGRES === "1")(
  "concilia o calendário editorial e a próxima execução, sem contar simulação, cancelamento ou pauta já vinculada",
  async () => {
    if (
      !["127.0.0.1", "localhost"].includes(
        new URL(process.env.DATABASE_URL!).hostname,
      )
    )
      throw Error("Apenas banco local");
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
    const sql = getSql();
    try {
      await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
      await sql`insert into "user"(id,email,name) values(${user},${user + "@example.invalid"},'Ana')`;
      await sql`insert into member(id,organization_id,user_id,role) values(${memberId},${org},${user},'owner')`;
      const { computeAvailability } =
        await import("@/server/agenda/availability");
      const slots = () =>
        computeAvailability(org, {
          sandbox: true,
          fromISO: "2026-05-01",
          toISO: "2026-05-01",
          now: new Date("2026-04-30T00:00:00Z"),
        });
      const before = await slots();
      expect(before.length).toBeGreaterThan(0);
      const post = randomUUID();
      await sql`insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,state,document,client_destinations,targets,instagram_status) values
    (${org},${post},false,${user},'key-demo','scheduled','{"schedule":"2026-05-01T03:00:00Z","accounts":["a","b"],"caption":"Nova coleção","instagramAutomation":{"rule":{"name":"Novidades"}}}','[{"id":"a","label":"Moda · instagram"},{"id":"b","label":"Loja · facebook"}]','[{"accountId":"a","status":"scheduled"}]',null)`;
      for (const [state, simulation, when] of [
        ["scheduled", true, "2026-05-01T15:00:00Z"],
        ["cancelled", false, "2026-05-01T16:00:00Z"],
        ["client_review", false, "2026-05-02T02:30:00Z"],
        ["unknown", false, "invalid"],
        ["scheduled", false, input.end.toISOString()],
      ] as const) {
        await sql`insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,state,document) values
     (${org},gen_random_uuid(),${simulation},${user},'key-demo',${state},${JSON.stringify({ accounts: ["a"], schedule: when, caption: state })}::text::jsonb)`;
      }
      await sql`insert into marketing_social_job(organization_id,key_id,owner_id,simulation,mode,brief,accounts,with_image,scheduled,run_at,status,post_id) values
    (${org},'key-demo',${user},false,'supervised','Pauta vinculada','[]',false,'2026-05-01T15:00Z','2026-05-01T14:30Z','review',${post}),
    (${org},'key-demo',${user},false,'automatic','Próxima pauta','["b"]',false,'2026-05-01T17:00Z','2026-05-01T16:30Z','waiting',null)`;
      await sql`insert into management_space(organization_id,paused) values(${org},false)`;
      await sql`insert into management_policy(organization_id,manager,member_id,settings,next_run) values(${org},'director',${memberId},'{"enabled":true}','2026-05-01T18:00Z')`;
      const rows = await socialEvents(input);
      expect(rows).toHaveLength(4);
      expect(rows.find((r) => r.name === "Nova coleção")).toMatchObject({
        kind: "social",
        day: "2026-05-01",
        time: "00:00",
        channels: ["Instagram", "Facebook"],
        automatic: true,
        description: expect.stringContaining("Novidades"),
        recordHref: expect.stringContaining("post=" + post),
      });
      expect(rows.find((r) => r.name === "client_review")).toMatchObject({
        time: "23:30",
        attention: true,
        automatic: false,
      });
      expect(rows.find((r) => r.kind === "editorial")).toMatchObject({
        name: "Próxima pauta",
        time: "14:00",
        automatic: true,
      });
      expect(rows.find((r) => r.kind === "management")).toMatchObject({
        time: "15:00",
        owner: "Ana",
        automatic: true,
      });
      await sql`update management_space set paused=true where organization_id=${org}`;
      expect(await socialEvents({ ...input, modules: new Set() })).toEqual([]);
      expect(
        await socialEvents({
          ...input,
          viewer: { ...input.viewer, userId: randomUUID() },
        }),
      ).toEqual([]);
      await sql`insert into settings_module(organization_id,module) values(${org},'marketing')`;
      const { agendaEntries } = await import("@/server/agenda/events");
      const read = () =>
        agendaEntries(
          org,
          "2026-05-01",
          "2026-05-01",
          input.timezone,
          "all",
          user,
          input.viewer,
        );
      expect(
        (await read()).filter((e) => e.name === "Nova coleção"),
      ).toHaveLength(1);
      await sql`update marketing_social_post set document=jsonb_set(document,'{schedule}','"2026-05-01T12:00:00Z"') where organization_id=${org} and id=${post}`;
      expect((await read()).find((e) => e.name === "Nova coleção")?.time).toBe(
        "09:00",
      );
      expect(await slots()).toEqual(before);
      await sql`update marketing_social_post set state='cancelled'  where organization_id=${org} and id=${post}`;
      expect((await socialEvents(input)).map((x) => x.name).sort()).toEqual([
        "Próxima pauta",
        "client_review",
      ]);
      vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
      const { socialAction } =
        await import("@/server/marketing/social-actions");
      const { governance } =
        await import("@/server/marketing/social-governance");
      const oldPost = randomUUID(),
        oldJob = randomUUID();
      await sql`insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,state,document,created_at)
        select ${org},case when i=0 then ${oldPost}::uuid else gen_random_uuid() end,true,${user},'local','scheduled','{}'::jsonb,now()+i*interval '1 second' from generate_series(0,500) i`;
      await sql`insert into marketing_social_job(organization_id,key_id,owner_id,simulation,mode,brief,accounts,with_image,scheduled,run_at,status,id)
        select ${org},'local',${user},true,'automatic','Post', '[]'::jsonb,false, now()+i*interval '1 second',now(),'waiting',case when i=0 then ${oldJob}::uuid else gen_random_uuid() end from generate_series(0,60) i`;
      expect(
        (await socialAction({ action: "load", key: "local" })).entries?.some(
          (x) => x.id === oldPost,
        ),
      ).toBe(false);
      expect(
        (
          await socialAction({ action: "load", key: "local", id: oldPost })
        ).entries?.at(-1)?.id,
      ).toBe(oldPost);
      expect(
        (await governance("local")).jobs.some((x) => x.id === oldJob),
      ).toBe(false);
      expect((await governance("local", "", oldJob)).jobs[0]?.id).toBe(oldJob);
    } finally {
      await sql`delete from organization where id=${org}`;
      await sql`delete from "user" where id=${user}`;
      vi.unstubAllEnvs();
    }
  },
);
