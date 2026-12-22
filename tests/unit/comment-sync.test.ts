import {
  importInstagramHistory,
  mergeReplies,
  applyInstagramState,
} from "@/server/marketing/instagram-comment-history";
import {
  readSocialInbox,
  actSocialInbox,
} from "@/server/marketing/inbox-social";
import { it, expect, vi } from "vitest";
import {
  readComments,
  findComment,
  syncComments,
  ingestComment,
} from "@/server/marketing/comment-sync";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
let db: ReturnType<typeof postgres>;
vi.mock("@/server/instagram/credentials", () => ({
  getInstagramCredentialsByOrg: async () => null,
}));
vi.mock("@/server/marketing/comment-pictures", () => ({
  hydrateCommentPictures: async () => {},
}));
vi.mock("@/server/marketing/access", () => ({
  marketingOwner: async () => ({ organizationId: "a" }),
}));
vi.mock("@/lib/auth/crm-access", () => ({
  needsConversationFilter: () => false,
  canUseModule: () => true,
}));
vi.mock("@/server/zernio/saved-keys", () => ({
  savedKeys: async () => [{ id: "key", token: "mock" }],
}));
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/server/zernio", () => ({ ZERNIO_BASE: "https://mock.invalid" }));
it.runIf(process.env.MARKETING_SOCIAL_POSTGRES === "1")(
  "sincroniza comentários, respostas e cursores sem duplicar",
  async () => {
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
    let stale = true;
    const fake = vi.fn(async (input: string) => {
      const u = new URL(input);
      if (u.host !== "mock.invalid") throw Error();
      if (u.pathname === "/accounts")
        return Response.json({
          accounts: [{ _id: "account", platform: "instagram" }],
        });
      if (u.pathname === "/inbox/mentions") return Response.json({ data: [] });
      const last = u.searchParams.has("cursor");
      const pagination = last ? {} : { nextCursor: "next" };
      const entry = (id: string) => ({
        id,
        message: "Olá",
        from: { id: "demo-user", name: "Perfil" },
      });
      if (u.pathname === "/inbox/comments")
        return Response.json({
          data: Array.from({ length: last ? 1 : 6 }, (_, i) => ({
            id: last ? "old" : String(i),
            accountId: "account",
            commentCount: 1,
          })),
          pagination,
        });
      if (u.pathname.endsWith("/0") && stale)
        return Response.json({ comments: [] });
      if (u.searchParams.has("commentId"))
        return Response.json({
          comments: [
            entry("child"),
            {
              ...entry("brand"),
              from: { isOwner: true },
              createdTime: "2026-12-21T10:55:00Z",
            },
          ],
        });
      if (u.pathname.endsWith("/1") && !last)
        return Response.json({
          comments: [{ ...entry("parent"), repliesHasMore: true }],
          pagination: { cursor: "next" },
        });
      return Response.json({
        comments: [
          entry("comment"),
          { ...entry("hidden"), isHidden: true },
          { ...entry("own"), from: { isOwner: true } },
        ],
      });
    });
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

      await db`create table organization(id text primary key)`;
      await db`insert into organization values ('a'),('b')`;
      await db.unsafe(readFileSync("drizzle/0198_inbox_comments.sql", "utf8"));
      await db.unsafe(`create table instagram_credentials(organization_id text,account_ref text,ig_user_id text, username text, source text, status text);
        create table instagram_automation_event(organization_id text,connection_key text,external_id text,person_id text,kind text default 'comment',post_id text default 'before-webhook',person_name text,person_username text,person_photo_url text,text text default 'Mensagem',received_at timestamptz default now(),comment_deleted_at timestamptz,comment_delete_started_at timestamptz,comment_parent_id text,comment_can_reply boolean default true,comment_thread jsonb,direct_sent_at timestamptz,public_reply_text text,public_status text);
        insert into instagram_credentials values('a','account','self','brand','zernio','connected');
        insert into instagram_automation_event(organization_id,connection_key,external_id,person_id) values
        ('a','zernio:account','original','person'),('a','zernio:account','from-brand','self'),('a','zernio:other','wrong','person'),('b','zernio:account','wrong-org','person');`);
      await db.unsafe(readFileSync("drizzle/0199_comment_history.sql", "utf8"));
      await db.unsafe(
        readFileSync("drizzle/0201_instagram_profile_photos.sql", "utf8"),
      );
      const n = {
        id: "account",
        platform: "instagram",
        profile: "profile",
        label: "Insta",
      };
      const sync = () => syncComments("a", "key", "mock", n);
      const read = () => readComments("a", "key", n);
      await sync();
      await sync();
      const rows = await read();
      expect(rows.rows).toHaveLength(8);
      const { saveCommentPictures, savedInstagramPhoto } =
        await vi.importActual<
          typeof import("@/server/marketing/comment-pictures")
        >("@/server/marketing/comment-pictures");
      const profiles = [
        {
          participantId: "demo-user",
          participantPicture: "https://example.org/photo.jpg",
        },
      ];
      await saveCommentPictures("b", "account", profiles);
      await saveCommentPictures("a", "other", profiles);
      await saveCommentPictures("a", "account", profiles, "other");
      await saveCommentPictures("a", "account", [
        { ...profiles[0]!, participantPicture: "http://example.org/photo.jpg" },
      ]);
      expect((await read()).rows[0]?.item.picture).toBeUndefined();
      await saveCommentPictures("a", "account", profiles, "key");
      expect((await read()).rows[0]?.item.picture).toBe(
        profiles[0]!.participantPicture,
      );
      expect(await savedInstagramPhoto("a", "account", "demo-user")).toBe(
        profiles[0]!.participantPicture,
      );
      expect(
        await savedInstagramPhoto("a", "account", "other-person"),
      ).toBeUndefined();
      await saveCommentPictures("a", "account", [
        {
          participantId: "first-dm",
          participantPicture: "https://example.org/new.jpg",
        },
      ]);
      await ingestComment("a", "key", n, "1", {
        id: "later",
        text: "oi",
        author: "Perfil",
        authorId: "first-dm",
        at: new Date().toISOString(),
      });
      expect(
        (await read()).rows.find((r) => r.item.id === "later")?.item.picture,
      ).toBe("https://example.org/new.jpg");
      await db`delete from inbox_comment where comment_id='later'`;
      expect(rows.rows[0]?.item.authorId).toEqual("demo-user");
      expect(
        rows.rows.find((r) => r.item.id === "parent")?.replies,
      ).toMatchObject([
        { origin: "network", body: "Olá", at: "2026-12-21T10:55:00Z" },
      ]);
      expect(rows.pending).toBe(1);
      expect((await readComments("b", "key", n)).rows).toHaveLength(0);
      expect((await readComments("a", "other", n)).rows).toHaveLength(0);
      expect(
        await findComment("a", "key", "mock", n, "1", "child"),
      ).toMatchObject({ id: "child" });
      expect(
        await findComment("a", "key", "mock", n, "1", "hidden"),
      ).toBeUndefined();
      const count = fake.mock.calls.length;
      await sync();
      expect(fake).toHaveBeenCalledTimes(count);
      const item = { id: "hidden", text: "Olá", author: "Perfil", at: "" };
      expect(await ingestComment("a", "key", n, "1", item)).toBe(false);
      expect((await read()).rows.some((r) => r.item.id === "hidden")).toBe(
        false,
      );
      expect(
        await ingestComment("a", "key", n, "0", { ...item, id: "comment" }),
      ).toBe(true);
      expect((await read()).pending).toBe(0);
      stale = false;
      await db`update inbox_comment_scan set due=now() where post='0'`;
      await sync();
      expect((await read()).pending).toBe(0);
      expect(
        await ingestComment("a", "key", n, "0", {
          id: "comment",
          text: "Olá",
          author: "Perfil",
          at: "",
        }),
      ).toBe(false);
      expect((await read()).rows).toHaveLength(9);
      for (let i = 0; i < 2; i++) await importInstagramHistory("a", "key", n);
      await db.unsafe(readFileSync("drizzle/0195_inbox_social.sql", "utf8"));
      const box = async () =>
        (await readSocialInbox()).rows.filter(
          (r) => r.social?.post === "before-webhook",
        );
      const imported = await box();
      expect(imported).toHaveLength(1);
      expect(imported[0]).toMatchObject({ unread: true, preview: "Mensagem" });
      await saveCommentPictures("a", "account", [
        {
          participantId: "person",
          participantPicture: "https://example.org/direct.jpg",
        },
      ]);
      const refreshed = (await box())[0]!;
      expect(refreshed.picture).toBe("https://example.org/direct.jpg");
      expect(refreshed.social?.item.authorId).toBeUndefined();
      expect(refreshed.unread).toBe(true);
      await actSocialInbox({ op: "read", id: imported[0]!.id });
      expect((await box())[0]?.unread).toBe(false);
      await ingestComment("a", "key", n, "before-webhook", {
        id: "original",
        author: "Teste",
        text: "Mensagem",
        at: new Date().toISOString(),
      });
      expect(await box()).toHaveLength(1);
      expect((await box())[0]?.unread).toBe(false);
      await actSocialInbox({ op: "close", id: imported[0]!.id });
      expect((await box())[0]?.archived).toBe(true);
      const restored = (await read()).rows.filter(
        (x) => x.post === "before-webhook",
      );
      expect(restored).toHaveLength(1);
      expect(restored[0]?.item.id).toBe("original");
      await db`update instagram_automation_event set public_status='sent',public_reply_text='Resposta' where external_id='original'`;
      expect(
        (await applyInstagramState("a", n, restored))[0]?.item,
      ).toMatchObject({ reply: "Resposta", blocked: true });
      expect(restored[0]?.replies).toMatchObject([
        { origin: "network", at: "", body: "Resposta" },
      ]);
      await db`update instagram_automation_event set public_reply_origin='automation',public_replied_at=now(),private_reply_text='No privado',direct_sent_at=now()-interval '5 seconds' where external_id='original'`;
      const updated = await applyInstagramState(
        "a",
        n,
        (await read()).rows.filter((x) => x.post === "before-webhook"),
      );
      expect(updated[0]?.replies).toMatchObject([
        { mode: "private", origin: "automation", body: "No privado" },
        { mode: "public", origin: "automation", body: "Resposta" },
      ]);
      await db`update instagram_automation_event set comment_deleted_at=now() where external_id='original'`;
      expect(await applyInstagramState("a", n, restored)).toHaveLength(0);
      expect(await box()).toHaveLength(0);
    } finally {
      await db?.end();
      cmd("rm", "-f", id);
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  },
  50000,
);
it("combina eco com resposta confirmada sem remover notas nem delegar origem automática por suposição", () => {
  const a = {
    id: "r",
    mode: "public",
    body: "Olá",
    state: "accepted",
    at: "2026-12-21T10:55:00Z",
  } as const;
  const remote = { ...a, id: "network:10", origin: "network" } as const;
  expect(mergeReplies([a], [remote])).toEqual([a]);
  expect(mergeReplies([{ ...a, mode: "note" }], [remote])).toHaveLength(2);
  expect(
    mergeReplies([a], [remote, { ...remote, id: "network:20" }]),
  ).toHaveLength(2);
});
