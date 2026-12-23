import { vi, it, expect, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import {
  buildPost,
  postStatus,
  changePost,
  recoverPost,
  destinations,
  organicStats,
  type Destination,
  type Publication,
} from "@/server/marketing/social-api";
import {
  automationContext,
  resolveInstagramTarget,
  bindPostAutomation,
  validatePostAutomation,
} from "@/server/marketing/post-automation";
import { socialAction } from "@/server/marketing/social-actions";
const replay = vi.hoisted(() => vi.fn());
vi.mock("@/server/instagram/automation-engine", () => ({
  processInstagramComment: replay,
}));
vi.mock("@/server/instagram/credentials", () => ({
  getInstagramCredentialsByOrg: async () => ({
    source: "zernio",
    status: "connected",
    accountRef: "abc",
    organizationId: "alpha",
  }),
}));
vi.mock("@/server/channels/enabled", () => ({
  enabledChannelsForOrg: async () => new Set(["instagram"]),
}));
let org = "alpha";
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/server/zernio", () => ({
  ZERNIO_BASE: "https://zernio.test/api/v1",
}));
vi.mock("@/server/zernio/saved-keys", () => ({
  savedToken: vi.fn(),
  savedKeys: vi.fn(),
}));
vi.mock("@/lib/ai", () => ({ chatJson: vi.fn() }));
vi.mock("@/server/marketing/access", () => ({
  marketingOwner: () => (org ? { organizationId: org, userId: "a" } : null),
}));
const accounts: Destination[] = [
  { id: "abc", platform: "instagram", name: "A", profile: "xyz" },
  { id: "def", platform: "linkedin", name: "B" },
];
const sample: Publication = {
  caption: "Post A",
  type: "image",
  media: "https://example.test/p.jpg",
  schedule: null,
  accounts: ["abc", "def"],
};
const automated: Publication = {
  ...sample,
  instagramAutomation: {
    accountId: "abc",
    rule: {
      name: "Oferta",
      postId: null,
      keywords: ["quero"],
      match: "phrase",
      privateText: "Mensagem interna",
      publicText: null,
      funnelId: "f1",
      entryStageId: "s1",
      fromStageId: null,
      continuation: null,
    },
  },
};
it("mantém a regra interna e usa apenas confirmação nativa inequívoca da conta escolhida", async () => {
  const payload = buildPost(automated, accounts);
  expect(JSON.stringify(payload)).not.toContain("Mensagem interna");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        id: "lote",
        status: "partial",
        platforms: [
          {
            accountId: "abc",
            platform: "instagram",
            status: "published",
            platformPostId: "17862799231234567890",
          },
          {
            accountId: "def",
            platform: "linkedin",
            status: "published",
            platformPostId: "33",
          },
        ],
      }),
    ),
  );
  const { targets } = await postStatus("fake", "lote");
  expect(resolveInstagramTarget("abc", targets)).toBe("17862799231234567890");
  expect(resolveInstagramTarget("def", targets)).toBeNull();
  expect(resolveInstagramTarget("abc", [...targets, ...targets])).toBeNull();
  expect(
    resolveInstagramTarget("abc", [
      { accountId: "abc", status: "scheduled", instagramId: "123" },
    ]),
  ).toBeNull();
  await expect(
    validatePostAutomation(
      "alpha",
      { ...automated, accounts: ["def"] },
      accounts,
    ),
  ).rejects.toThrow(/conta/);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  org = "alpha";
});
it("valida destinos, horário e mídia", () => {
  expect(buildPost(sample, accounts)).toMatchObject({
    publishNow: true,
    mediaItems: [{ type: "image", url: sample.media }],
    platforms: [
      { platform: "instagram", accountId: "abc" },
      { platform: "linkedin", accountId: "def" },
    ],
  });
  const schedule = new Date(Date.now() + 300000).toISOString();
  const body = buildPost({ ...sample, schedule }, accounts);
  expect(body).toHaveProperty("scheduledFor", schedule);
  expect(body).not.toHaveProperty("publishNow");
  for (const input of [
    { accounts: ["abc", "abc"] },
    { accounts: ["fake"] },
    { media: "" },
    { media: "http://localhost" },
    { schedule: new Date().toISOString() },
  ])
    expect(() => buildPost({ ...sample, ...input }, accounts)).toThrow();
  expect(
    buildPost({ ...sample, type: "video", accounts: ["def"] }, [
      { ...accounts[1]!, platform: "tiktok" },
    ]).platforms[0]?.platformOptions?.draft,
  ).toBe(true);
});
it("página de perfis, painel de um perfil e horário da conta", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  const fake = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        accounts: [
          {
            _id: "abc",
            platform: "instagram",
            username: "A",
            profileId: { _id: "xyz" },
          },
          { _id: "not", platform: "instagram", enabled: false },
        ],
        pagination: { nextCursor: "next" },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ accounts: [{ _id: "def", platform: "googleads" }] }),
    )
    .mockResolvedValueOnce(
      Response.json({
        totals: { impressions: 88 },
        followers: { current: 1, gained: 0 },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        slots: [
          { day_of_week: 1, hour: 10, avg_engagement: 22, post_count: 2 },
        ],
      }),
    );
  vi.stubGlobal("fetch", fake);
  const all = await destinations("secret");
  expect(all).toHaveLength(1);
  expect(fake.mock.calls[1]![0]).toContain("cursor=next");
  expect((await organicStats("secret", all[0]!, 30)).times).toHaveLength(1);
  expect(fake.mock.calls[2]![0]).toContain("profileId=xyz");
  expect(fake.mock.calls[3]![0]).toContain("accountId=abc");
});
it("bloqueia a escrita sem autorização e usa chave de idempotência", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("MARKETING_SOCIAL_WRITES", "0");
  const fake = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ id: "post01", status: "partial" }));
  vi.stubGlobal("fetch", fake);
  const body = buildPost(sample, accounts);
  await expect(postStatus("secret", "draft", body)).rejects.toThrow();
  expect(fake).not.toHaveBeenCalled();
  vi.stubEnv("MARKETING_SOCIAL_WRITES", "1");
  expect((await postStatus("secret", "draft", body)).state).toBe("partial");
  expect(fake.mock.calls[0]![1].headers["Idempotency-Key"]).toBe("draft");
});
it("exige acesso e não aciona rede ou IA no simulador", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  const fake = vi.fn();
  vi.stubGlobal("fetch", fake);
  expect((await socialAction({ action: "init" })).demo).toBe(true);
  expect(
    (await socialAction({ action: "caption", brief: "texto", confirmed: true }))
      .caption,
  ).toContain("texto");
  const { stats } = await socialAction({
    action: "stats",
    key: "local",
    account: "local-insta",
  });
  expect(stats?.daily).toHaveLength(30);
  expect(stats?.totals.clicks).toBeGreaterThan(0);
  expect(stats?.totals.clicks).toBe(
    stats?.daily.reduce((sum, day) => sum + (day.clicks ?? 0), 0),
  );
  org = "";
  expect((await socialAction({ action: "init" })).error).toBeTruthy();
  expect(fake).not.toHaveBeenCalled();
});
it.runIf(process.env.MARKETING_SOCIAL_POSTGRES === "1")(
  "rascunho isolado, aprovação concorrente, sem envio externo",
  async () => {
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    const fake = vi.fn();
    vi.stubGlobal("fetch", fake);
    const cmd = (...args: string[]) =>
      execFileSync("docker", args, { encoding: "utf8" }).trim();
    const password = randomBytes(22).toString("hex");
    const id = cmd(
      "run",
      "--rm",
      "--pull=never",
      "-d",
      "-e",
      "POSTGRES_PASSWORD=" + password,
      "--tmpfs",
      "/var/lib/postgresql/data",
      "-p",
      "127.0.0.1::5432",
      "postgres:16-alpine",
    );
    try {
      for (let i = 0; i < 90; i++) {
        if (
          cmd(
            "exec",
            id,
            "sh",
            "-c",
            "pg_isready -h 127.0.0.1 -U postgres || true",
          ).includes("accepting connections")
        )
          break;
        await wait(250);
      }
      db = postgres({
        host: "127.0.0.1",
        port: Number(cmd("port", id, "5432/tcp").split(":")[1]),
        user: "postgres",
        database: "postgres",
        password,
      });
      await db.unsafe(
        "create table organization(id text primary key);insert into organization values ('alpha'),('beta');",
      );
      await db.unsafe(readFileSync("drizzle/0192_social_studio.sql", "utf8"));
      await db.unsafe(
        readFileSync("drizzle/0197_social_workflows.sql", "utf8"),
      );
      const saved = await socialAction({
        action: "save",
        key: "local",
        post: { ...sample, accounts: ["local-linkedin"] },
      });
      expect(saved.review).toBeTruthy();
      const confirm = () =>
        socialAction({
          action: "approve",
          post: { ...sample, accounts: ["local-linkedin"] },
          id: saved.review,
          key: "local",
          confirmed: true,
        });
      org = "beta";
      expect((await confirm()).error).toBeTruthy();
      expect(
        (await socialAction({ action: "load", key: "local" })).entries,
      ).toHaveLength(0);
      org = "alpha";
      expect(
        (
          await socialAction({
            action: "approve",
            post: { ...sample, accounts: ["local-linkedin"] },
            key: "local",
            id: saved.review,
          })
        ).error,
      ).toBeTruthy();
      const concurrent = await Promise.all([confirm(), confirm()]);
      expect(
        concurrent.filter((r) => r.entries?.[0]?.state === "published"),
      ).toHaveLength(1);
      const draft = { ...sample, accounts: ["local-insta"], media: "" };
      const initial = await socialAction({
        action: "save",
        key: "local",
        post: draft,
      });
      expect(initial.review).toBeTruthy();
      const input = {
        key: "local",
        id: initial.review,
        confirmed: true as const,
      };
      expect(
        (await socialAction({ ...input, action: "approve", post: draft }))
          .error,
      ).toBeTruthy();
      const post = {
        ...draft,
        media: sample.media,
        schedule: new Date(Date.now() + 3600000).toISOString(),
      };
      const res = await socialAction({ ...input, action: "save", post });
      expect(res.review).toBe(initial.review);
      expect(
        (
          await socialAction({
            ...input,
            action: "approve",
            post: { ...post, caption: "stale" },
          })
        ).error,
      ).toBeTruthy();
      const approved = await socialAction({
        ...input,
        action: "approve",
        post,
      });
      expect(approved.entries?.[0]?.state).toBe("scheduled");
      expect(approved.entries?.[0]?.targets?.[0]?.accountId).toBe(
        "local-insta",
      );
      const update = {
        ...post,
        schedule: new Date(Date.now() + 7200000).toISOString(),
      };
      const changed = await socialAction({
        ...input,
        action: "update",
        post: update,
      });
      expect(changed.entries?.[0]?.document.schedule).toBe(update.schedule);
      const cancel = await socialAction({ ...input, action: "cancel" });
      expect(cancel.entries?.[0]?.state).toBe("cancelled");
      expect(
        (await socialAction({ ...input, action: "cancel" })).error,
      ).toBeTruthy();
      await db`UPDATE marketing_social_post SET state='client_changes',client_contact_id='contact' WHERE id=${initial.review!}`;
      expect(
        (
          await socialAction({
            ...input,
            action: "save",
            post: { ...post, accounts: ["local-fb"] },
          })
        ).error,
      ).toBeTruthy();
      expect(
        (await socialAction({ ...input, action: "save", post })).entries?.[0]
          ?.state,
      ).toBe("client_changes");
      expect(
        (await socialAction({ ...input, action: "approve", post })).error,
      ).toBeTruthy();
      vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
      vi.stubEnv("MARKETING_SOCIAL_WRITES", "1");
      await db.unsafe(
        "create table lead(id text primary key); create table conversation(id text primary key)",
      );
      for (const file of [
        "0140_instagram_automations",
        "0142_instagram_message_variables",
        "0143_instagram_comment_workspace",
        "0144_instagram_publication_management",
        "0202_post_automation",
      ]) {
        await db.unsafe(readFileSync("drizzle/" + file + ".sql", "utf8"));
      }
      await db.unsafe(`create table settings_module(organization_id text,module text);
       insert into settings_module values ('alpha','instagram_automations');
       create table member(organization_id text,role text,user_id text,team_invitation_pending boolean);
       insert into member values('alpha','owner','a',false);
       create table sales_funnel(organization_id text,id text,name text);
       insert into sales_funnel values ('alpha','f1','Principal');
       create table pipeline_stage(organization_id text,id text,funnel_id text,name text,position int,color text,kind text);
       insert into pipeline_stage values ('alpha','s1','f1','Novo',1,null,'open')`);
      const [row] =
        await db`insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,document,reviewed_at,state,targets)
       values ('alpha',gen_random_uuid(),false,'a','key',${JSON.stringify(automated)}::text::jsonb,now()-interval '1 minute','partial','[{"accountId":"abc","status":"published","instagramId":"123"}]') returning id`;
      await db`insert into instagram_automation_event(organization_id,connection_key,kind,external_id,person_id,post_id,text,received_at,replay_eligible)
        select 'alpha','zernio:abc','comment',n::text,'u','123','quero',now(),n=1 from generate_series(1,2) n`;
      await bindPostAutomation("beta", row!.id);
      expect(replay).not.toHaveBeenCalled();
      await bindPostAutomation("alpha", row!.id);
      await bindPostAutomation("alpha", row!.id);
      expect(replay).toHaveBeenCalledTimes(1);
      expect(replay.mock.calls[0]![1]).toMatchObject({
        id: "1",
        postId: "123",
      });
      expect(
        await db`select post_id,social_post_id from instagram_automation`,
      ).toEqual([{ post_id: "123", social_post_id: row!.id }]);
      const context = await automationContext("alpha");
      const existing = context!.existing[0]!;
      expect(existing.rule).toEqual(automated.instagramAutomation!.rule);
      const shared = {
        ...automated,
        instagramAutomation: {
          accountId: "abc",
          ruleId: existing.id,
          rule: existing.rule,
        },
      };
      await validatePostAutomation("alpha", shared, accounts);
      await expect(
        validatePostAutomation(
          "alpha",
          {
            ...shared,
            instagramAutomation: {
              ...shared.instagramAutomation,
              rule: { ...existing.rule, privateText: "Outra mensagem" },
            },
          },
          accounts,
        ),
      ).rejects.toThrow(/regra mudou/);
      const add = async (nativeId: string) => {
        const [newPost] =
          await db`insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,document,reviewed_at,state,targets)
       values ('alpha',gen_random_uuid(),false,'a','key',${JSON.stringify(shared)}::text::jsonb,now()-interval '1 minute','published',${JSON.stringify([{ accountId: "abc", status: "published", instagramId: nativeId }])}::text::jsonb) returning id`;
        return String(newPost!.id);
      };
      const next = await add("456");
      await db`insert into instagram_automation_event(organization_id,connection_key,kind,external_id,person_id,post_id,text,received_at,replay_eligible)
        values('alpha','zernio:abc','comment','3','v','456','quero',now(),true)`;
      await bindPostAutomation("alpha", next);
      await bindPostAutomation("alpha", next);
      expect(replay).toHaveBeenCalledTimes(2);
      expect(replay.mock.calls[1]![1]).toMatchObject({ postId: "456" });
      expect(
        await db`select post_id,settings->'postIds' ids from instagram_automation`,
      ).toEqual([{ post_id: "123", ids: ["123", "456"] }]);
      const blocked = await add("789");
      await db`update instagram_automation set active_since=null`;
      await bindPostAutomation("alpha", blocked);
      expect(
        (
          await db`select instagram_status from marketing_social_post where id=${blocked}`
        )[0]?.instagram_status,
      ).toBe("blocked");
      await db`delete from instagram_automation`;
      await bindPostAutomation("alpha", row!.id);
      expect(await db`select id from instagram_automation`).toHaveLength(0);
      expect(fake).not.toHaveBeenCalled();
    } finally {
      await db?.end();
      cmd("rm", "-f", id);
    }
  },
  50000,
);

it("legendas por conta, carrossel, Pinterest e YouTube em v2", () => {
  const payload = buildPost(
    {
      ...sample,
      extras: ["https://example.test/segunda.jpg"],
      captions: { abc: "Insta" },
    },
    accounts,
  );
  expect(payload.mediaItems).toHaveLength(2);
  expect(payload.platforms[0]).toMatchObject({ customContent: "Insta" });
  expect(payload.platforms[1]).not.toHaveProperty("customContent");
  const youtube: Destination = { id: "yt", platform: "youtube", name: "Canal" };
  const pin: Destination = { id: "pin", platform: "pinterest", name: "Loja" };
  const video: Publication = { ...sample, type: "video", accounts: ["yt"] };
  expect(() => buildPost(video, [youtube])).toThrow(/título/);
  expect(
    buildPost({ ...video, title: "Vídeo" }, [youtube]).platforms[0],
  ).toMatchObject({ platformOptions: { title: "Vídeo" } });
  expect(
    buildPost({ ...sample, accounts: ["pin"], boardIds: { pin: "5112" } }, [
      pin,
    ]).platforms[0],
  ).toMatchObject({ platformOptions: { boardId: "5112" } });
  expect(() =>
    buildPost({ ...video, title: "X", extras: [sample.media] }, [youtube]),
  ).toThrow(/carrossel/);
});
it("concilia destinos e altera o agendamento sem criar publicação repetida", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("MARKETING_SOCIAL_WRITES", "1");
  const post = {
    id: "remote",
    externalId: "draft",
    status: "partial",
    platforms: [
      {
        accountId: "abc",
        status: "published",
        platformPostUrl: "https://example.test/post",
      },
      {
        accountId: "def",
        status: "failed",
        platformPostUrl: "javascript:alert(1)",
      },
    ],
  };
  const fake = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: [post] }))
    .mockResolvedValueOnce(Response.json({ ...post, status: "scheduled" }))
    .mockResolvedValueOnce(Response.json({ deleted: true, id: "remote" }));
  vi.stubGlobal("fetch", fake);
  const recovered = await recoverPost("token", "draft");
  expect(recovered.targets[0]?.url).toBe("https://example.test/post");
  expect(recovered.targets[1]).not.toHaveProperty("url");
  expect(fake.mock.calls[0]![0]).toContain("/v2/posts?externalId=draft");
  const payload = buildPost(
    { ...sample, schedule: new Date(Date.now() + 3600000).toISOString() },
    accounts,
  );
  await changePost("token", "remote", payload, true);
  expect(fake.mock.calls[1]![1].method).toBe("PATCH");
  expect((await changePost("token", "remote", null, true)).state).toBe(
    "cancelled",
  );
  expect(fake.mock.calls[2]![1].method).toBe("DELETE");
});
it("distingue recusa explícita de falta de confirmação e suprime erros privados", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("MARKETING_SOCIAL_WRITES", "1");
  const fake = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ error: { message: "private" } }, { status: 403 }),
    )
    .mockResolvedValueOnce(
      Response.json({ error: { message: "private" } }, { status: 503 }),
    );
  vi.stubGlobal("fetch", fake);
  const payload = buildPost(sample, accounts);
  const { PostRefused } = await import("@/server/marketing/social-api");
  const refused = await postStatus("secret", "draft", payload).catch((e) => e);
  expect(refused).toBeInstanceOf(PostRefused);
  expect(refused.message).toContain("403");
  expect(refused.message).not.toContain("private");
  await expect(
    postStatus("secret", "draft", payload),
  ).rejects.not.toBeInstanceOf(PostRefused);
});

it("preserva a ordem do carrossel na publicação e na alteração do agendamento", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("MARKETING_SOCIAL_WRITES", "1");
  const fake = vi
    .fn()
    .mockImplementation(async () =>
      Response.json({ id: "post01", status: "scheduled" }),
    );
  vi.stubGlobal("fetch", fake);
  const extras = ["https://example.test/02.jpg", "https://example.test/03.jpg"];
  const schedule = new Date(Date.now() + 600000).toISOString();
  await postStatus(
    "secret",
    "draft",
    buildPost({ ...sample, schedule, extras }, accounts),
  );
  await changePost(
    "secret",
    "post01",
    buildPost(
      {
        ...sample,
        schedule,
        media: extras[1]!,
        extras: [sample.media, extras[0]!],
      },
      accounts,
    ),
    true,
  );
  const payloads = fake.mock.calls.map(([, options]) =>
    JSON.parse(options.body),
  );
  expect(payloads.map((body) => body.mediaItems)).toEqual(
    [
      [sample.media, ...extras],
      [extras[1], sample.media, extras[0]],
    ].map((urls) => urls.map((url) => ({ type: "image", url }))),
  );
  for (const body of payloads) {
    expect(body.scheduledFor).toBe(schedule);
    expect(body.publishNow).toBeUndefined();
  }
});
it("respeita limites de carrossel por rede e rejeita mídias adicionais inválidas", () => {
  const extras = Array.from(
    { length: 9 },
    (_, i) => "https://example.test/" + i + ".jpg",
  );
  const post = { ...sample, extras, accounts: ["abc"] };
  expect(buildPost(post, accounts).mediaItems).toHaveLength(10);
  expect(() => buildPost({ ...sample, extras }, accounts)).toThrow(/linkedin/);
  for (const invalid of [
    [...extras, sample.media],
    [""],
    ["http://localhost/file"],
  ])
    expect(() => buildPost({ ...post, extras: invalid }, accounts)).toThrow();
});

it("envia Story exclusivamente ao Instagram, com uma mídia e sem regra de comentários", () => {
  const story = { ...sample, accounts: ["abc"], story: true };
  const schedule = new Date(Date.now() + 3600000).toISOString();
  expect(buildPost({ ...story, schedule }, accounts)).toMatchObject({
    scheduledFor: schedule,
    platforms: [{ platform: "instagram", platformOptions: { contentType: "story" } }],
  });
  expect(buildPost({ ...story, story: false }, accounts).platforms[0]).not.toHaveProperty("platformOptions");
  expect(() => buildPost({ ...story, accounts: sample.accounts }, accounts)).toThrow(/Story/);
  expect(() => buildPost({ ...story, extras: [sample.media] }, accounts)).toThrow(/Story/);
  expect(() => buildPost({ ...automated, ...story }, accounts)).toThrow(/Story/);
});
