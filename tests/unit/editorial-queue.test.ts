import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { manageSocial, governance } from "@/server/marketing/social-governance";
import { socialEvents } from "@/server/agenda/social-events";
const org = randomUUID(),
  user = randomUUID(),
  viewer = { organizationId: org, userId: user, role: "owner" as const };
vi.mock("@/server/marketing/access", () => ({
  marketingOwner: async () => viewer,
}));
it.runIf(process.env.AGENDA_SOCIAL_POSTGRES === "1")(
  "edita só a pauta escolhida, mantém a Agenda e protege gerações e vínculos",
  async () => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    const sql = getSql();
    const now = Date.now(),
      a = new Date(now + 86400000).toISOString(),
      b = new Date(now + 86400000 * 2).toISOString(),
      c = new Date(now + 86400000 * 3).toISOString();
    const plan = {
      mode: "automatic" as const,
      confirmed: true as const,
      dates: [a, b],
      brief: "Teste de pauta ".repeat(20).trim(),
      accounts: ["local-insta"],
      image: true,
    };
    const read = async () => (await governance("local")).jobs;
    const events = () =>
      socialEvents({
        viewer,
        memberId: "test",
        team: true,
        org,
        start: new Date(now),
        end: new Date(now + 4 * 86400000),
        timezone: "America/Sao_Paulo",
        modules: new Set(["marketing"]),
      });
    try {
      await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
      await sql`insert into "user"(id,email,name) values(${user},${user + "@example.invalid"},'QA')`;
      await sql`insert into member(id,organization_id,user_id,role) values('test',${org},${user},'owner')`;
      await sql`insert into settings_module(organization_id,module) values(${org},'marketing')`;
      expect(await manageSocial("local", { kind: "plan", plan })).toContain(
        "Pauta programada",
      );
      const jobs = await read();
      expect(jobs).toHaveLength(2);
      const first = jobs[0]!,
        second = jobs[1]!;
      expect(first.brief).toEqual(plan.brief);
      const change = {
        kind: "editJob" as const,
        id: first.id,
        revision: first.revision,
        plan: { ...plan, dates: [c], brief: "Somente um item atualizado" },
      };
      expect(await manageSocial("local", { ...change, plan })).toContain(
        "somente um horário",
      );
      expect(
        await manageSocial("local", {
          ...change,
          plan: { ...change.plan, image: false },
        }),
      ).toContain("Instagram");
      expect(await manageSocial("local", change)).toBe("Pauta atualizada.");
      expect(await manageSocial("local", change)).toContain("mudou");
      expect(await events()).toHaveLength(2);
      const updated = (await read()).find((x) => x.id === first.id)!;
      expect(updated.brief).toBe(change.plan.brief);
      expect((await read()).find((x) => x.id === second.id)).toEqual(second);
      const [row] =
        await sql`select scheduled,run_at from marketing_social_job where organization_id=${org} and id=${first.id}`;
      expect(new Date(row!.scheduled).toISOString()).toBe(c);
      expect(new Date(row!.run_at).getTime()).toEqual(Date.parse(c) - 1800000);
      const remove = {
        kind: "removeJob" as const,
        id: first.id,
        revision: updated.revision,
      };
      expect(await manageSocial("other", remove)).toContain("mudou");
      expect(await manageSocial("local", remove)).toContain("excluído");
      expect(await events()).toHaveLength(1);
      await sql`update marketing_social_job set status='working',claimed_at=now() where organization_id=${org} and id=${second.id}`;
      const current = (await read())[0]!;
      expect(
        await manageSocial("local", {
          kind: "removeJob",
          id: current.id,
          revision: current.revision,
        }),
      ).toContain("mudou");
      await sql`update marketing_social_job set status='review' where organization_id=${org} and id=${second.id}`;
      const review = (await read())[0]!;
      expect(
        await manageSocial("local", {
          ...change,
          id: review.id,
          revision: review.revision,
        }),
      ).toBe("Pauta reprogramada.");
      const fresh = (await read())[0]!;
      expect(fresh.id).not.toBe(review.id);
      const post = randomUUID();
      await sql`insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,state,document) values(${org},${post},true,${user},'local','draft','{}')`;
      await sql`update marketing_social_job set status='draft',post_id=${post} where organization_id=${org} and id=${fresh.id}`;
      const linked = (await read())[0]!;
      expect(linked.postId).toBe(post);
      expect(
        await manageSocial("local", {
          ...change,
          id: linked.id,
          revision: linked.revision,
        }),
      ).toContain("mudou");
      expect(
        await manageSocial("local", {
          kind: "removeJob",
          id: linked.id,
          revision: linked.revision,
        }),
      ).toContain("excluído");
      expect(await read()).toEqual([]);
      expect(
        await sql`select state from marketing_social_post where organization_id=${org} and id=${post}`,
      ).toHaveLength(1);
    } finally {
      await sql`delete from organization where id=${org}`;
      await sql`delete from "user" where id=${user}`;
      vi.unstubAllEnvs();
    }
  },
);
