"use server";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { marketingOwner } from "./access";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { hydrateCommentPictures } from "./comment-pictures";
import { applyInstagramState, mergeReplies } from "./instagram-comment-history";
import { readComments, findComment } from "./comment-sync";
import { savedKeys } from "@/server/zernio/saved-keys";
import {
  call,
  sendInboxComment,
  inboxCommentRepliesEnabled,
  feed,
  mutation,
  networks,
  reviews,
  schema,
} from "./community-api";
import {
  privateReply,
  type Area,
  type Entry,
  type Network,
} from "@/lib/marketing-community";
import type { InboxEmail } from "@/lib/zernio-inbox";
import type { Reply, Mode } from "@/lib/inbox-social";

const simulation = () => process.env.WORDPANE_LOCAL_SIMULATOR === "1";
async function access() {
  const s = await marketingOwner();
  if (!s || needsConversationFilter(s) || !canUseModule(s, "inbox", true))
    throw Error();
  return s.organizationId;
}
function idOf(section: Area, account: string, item: string, post?: string) {
  return createHash("sha256")
    .update(JSON.stringify([section, account, item, post || ""]))
    .digest("hex");
}
function addRow(
  rows: Map<string, InboxEmail>,
  demo: boolean,
  section: Area,
  source: string,
  n: Network,
  item: Entry,
  post?: string,
  caption?: string,
  replies: Reply[] = [],
) {
  if (item.own) return;
  delete item.authorId;
  const id = idOf(section, n.id, item.id, post);
  const time = Number.isFinite(Date.parse(item.at)) ? item.at : undefined;
  rows.set(id, {
    id,
    key: "social:" + id,
    name: item.author,
    preview:
      item.text ||
      (item.rating ? item.rating + " de 5 estrelas" : "Ver interação"),
    picture: item.picture,
    proof: "",
    time,
    unread: !item.reply,
    account: { accountId: n.id, name: n.label, platform: n.platform },
    social: {
      source,
      section,
      item,
      post,
      caption,
      history: replies,
      demo,
      writable:
        demo ||
        (section === "comments" && inboxCommentRepliesEnabled()) ||
        process.env.MARKETING_COMMUNITY_WRITES === "1",
    },
  });
}
async function collect(keys: Awaited<ReturnType<typeof savedKeys>>) {
  const accounts: { source: string; n: Network }[] = [];

  const demo = simulation(),
    rows = new Map<string, InboxEmail>();
  let incomplete = false;
  const add = addRow.bind(null, rows, demo);
  if (demo) {
    const examples = [
      [
        "instagram",
        "comments",
        "Mariana Costa",
        "Quanto custa o plano para uma equipe de cinco pessoas?",
        "mariana",
      ],
      [
        "tiktok",
        "mentions",
        "Alice Pires",
        "@wordpanecrm é esse o CRM que te falei!",
        "alice",
      ],
      [
        "facebook",
        "comments",
        "Bruno Nunes",
        "Tem integração com o Google Agenda?",
        "bruno",
      ],
      [
        "googlebusiness",
        "reviews",
        "Joana Freitas",
        "A equipe ajudou em toda a implantação.",
        "joana",
      ],
      [
        "linkedin",
        "comments",
        "André Santos",
        "O painel mostra o retorno de cada campanha?",
        "andre",
      ],
      [
        "youtube",
        "comments",
        "Alex Martins",
        "Como faço para importar meus contatos?",
        "alex",
      ],
      [
        "threads",
        "mentions",
        "Júlia Prado",
        "Vocês têm um vídeo sobre isso?",
        "julia",
      ],
    ] as const;
    examples.forEach(([platform, section, author, text, pic], i) =>
      add(
        section,
        "demo",
        { id: platform, label: "Demonstração", platform, profile: "demo" },
        {
          id: pic,
          text,
          author,
          at: new Date(
            Math.floor(Date.now() / 3600000) * 3600000 - i * 600000,
          ).toISOString(),
          picture: "/agent-portraits/" + pic + ".webp",
          rating: section === "reviews" ? 5 : undefined,
          blocked: section === "mentions",
        },
        section === "comments" ? "demo" : undefined,
        section === "comments"
          ? "Atendimento e vendas em um só lugar · Conheça o WordPane CRM"
          : undefined,
      ),
    );
  } else {
    const jobs: (() => Promise<void>)[] = [];
    for (const k of keys) {
      for (const section of ["comments", "mentions", "reviews"] as const) {
        jobs.push(async () => {
          for (const n of await networks(k.token, section)) {
            if (section === "comments") {
              accounts.push({ source: k.id, n });
              continue;
            }
            jobs.push(async () => {
              const q = {
                section,
                account: n.id,
                action: { kind: "read" as const },
              };
              const list =
                section === "reviews"
                  ? await reviews(k.token, n)
                  : await feed(k.token, n, q);
              if (list.next) incomplete = true;
              for (const item of list.items) add(section, k.id, n, item);
            });
          }
        });
      }
    }
    async function worker() {
      while (jobs.length) {
        const job = jobs.shift();
        try {
          await job?.();
        } catch {
          incomplete = true;
        }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
  }
  return { rows: [...rows.values()], incomplete, accounts };
}
const cache = new Map<
  string,
  { until: number; data: ReturnType<typeof collect> }
>();
export async function readSocialInbox() {
  const org = await access(),
    demo = simulation(),
    sql = getSql(),
    keys = demo ? [] : await savedKeys(org),
    key =
      org +
      ":" +
      demo +
      ":" +
      keys
        .map((k) => k.id)
        .sort()
        .join(",");
  let current = cache.get(key);
  if (!current || current.until < Date.now()) {
    for (const [k, c] of cache) if (c.until < Date.now()) cache.delete(k);
    current = { data: collect(keys), until: Date.now() + 90000 };
    cache.set(key, current);
  }
  const snapshot = await current.data;
  let pendingComments = 0,
    incomplete = snapshot.incomplete;
  // Only remote account discovery, mentions and reviews are cached. Re-read
  // local comments on every poll, including webhooks received since discovery.
  const merged = new Map(structuredClone(snapshot.rows).map((r) => [r.id, r]));
  for (const { source, n } of snapshot.accounts) {
    try {
      const local = await readComments(org, source, n);
      pendingComments += local.pending;
      incomplete ||= local.incomplete;
      await hydrateCommentPictures(org, n, local.rows).catch(() => {});
      for (const { item, post, caption, replies } of await applyInstagramState(
        org,
        n,
        local.rows,
      ))
        addRow(
          merged,
          demo,
          "comments",
          source,
          n,
          item,
          post,
          caption,
          replies,
        );
    } catch {
      incomplete = true;
    }
  }
  const rows = [...merged.values()];

  if (rows.length) {
    const ids = rows.map((r) => r.id);
    const states =
      await sql`select id,seen,archived,history from inbox_social_state where organization_id=${org} and simulation=${demo} and id=any(${ids}::text[])`;
    const byId = new Map(states.map((v) => [v.id, v]));
    for (const r of rows) {
      const st = byId.get(r.id);
      if (st) {
        r.archived = st.archived;
        r.unread = !st.seen && !r.social!.item.reply;
        r.social!.history = mergeReplies(st.history, r.social!.history);
      }
      const last = r
        .social!.history.filter(
          (h) => h.mode !== "note" && h.state === "accepted",
        )
        .at(-1);
      if (last) {
        r.unread = false;
        r.preview =
          (last.origin === "automation" ? "Robô: " : "Resposta: ") + last.body;
        if (last.at && Date.parse(last.at) > (Date.parse(r.time || "") || 0))
          r.time = last.at;
      }
    }
  }
  return { rows, incomplete, pendingComments };
}
const input = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  confirmed: z.boolean().optional(),
  op: z.enum(["read", "close", "open", "public", "private", "note"]),
  body: z.string().trim().max(1000).optional(),
});
export async function actSocialInbox(value: z.input<typeof input>) {
  const org = await access(),
    demo = simulation(),
    sql = getSql(),
    { id, op, body, confirmed } = input.parse(value);
  if ((op === "private" || op === "public") && confirmed !== true)
    throw Error();
  if (
    !checkRateLimit("social-inbox:" + org, { max: 120, windowMs: 60000 })
      .allowed
  )
    throw Error();
  const row = (await readSocialInbox()).rows.find((t) => t.id === id);
  if (!row?.social) throw Error();
  await sql`insert into inbox_social_state(organization_id,id,simulation,seen) values(${org},${id},${demo},true) on conflict(organization_id,id,simulation) do update set seen=true`;
  if (op === "read") return;
  if (op === "close" || op === "open") {
    await sql`update inbox_social_state set archived=${op === "close"} where organization_id=${org} and id=${id} and simulation=${demo}`;
    return;
  }
  if (!body) throw Error();
  const mode: Mode = op,
    s = row.social;
  const reply: Reply = {
    id: randomUUID(),
    mode,
    body,
    at: new Date().toISOString(),
    state: "accepted",
  };
  if (mode === "note") {
    await sql`update inbox_social_state set history=history||${JSON.stringify([reply])}::jsonb where organization_id=${org} and id=${id} and simulation=${demo}`;
    return;
  }
  if (
    mode === "private" &&
    (!privateReply(row.account.platform) || s.section !== "comments")
  )
    throw Error();
  if (
    s.history.some((h) => h.mode === mode) ||
    !s.writable ||
    s.item.blocked ||
    s.item.reply ||
    row.archived
  )
    throw Error();
  let send: (() => Promise<unknown>) | undefined;
  if (!demo) {
    const key = (await savedKeys(org)).find((k) => k.id === s.source);
    if (!key) throw Error();
    const a = (await networks(key.token, s.section)).find(
      (n) => n.id === row.account.accountId,
    );
    if (!a) throw Error();
    const q = schema.parse({
      confirmed,
      section: s.section,
      account: a.id,
      post: s.post,
      action: { kind: "reply", message: body, id: s.item.id },
    });
    const verified =
      s.section === "comments" && s.post
        ? await findComment(org, key.id, key.token, a, s.post, s.item.id)
        : undefined;
    const f =
        s.section === "comments"
          ? { items: verified ? [verified] : [] }
          : await feed(key.token, a, q),
      item = f.items.find((x) => x.id === s.item.id);
    if (!item || item.blocked || item.reply || item.text !== s.item.text)
      throw Error();
    if (s.section === "comments") {
      const post = s.post;
      if (
        !post ||
        item.own ||
        (mode === "private" && !privateReply(a.platform))
      )
        throw Error();
      send = () =>
        sendInboxComment(
          key.token,
          a.id,
          post,
          item.id,
          body,
          mode === "private",
        );
    } else {
      const req = mutation(q, a, f);
      if (!req) throw Error();
      send = () => call(key.token, req.path, {}, req.method, req.body);
    }
  }
  reply.state = demo ? "accepted" : "pending";
  const claim =
    await sql`update inbox_social_state set history=history||${JSON.stringify([reply])}::jsonb where organization_id=${org} and id=${id} and simulation=${demo} and not archived and not history @> ${JSON.stringify([{ mode }])}::jsonb returning id`;
  if (!claim.length) throw Error();
  if (send) {
    try {
      await send();
      reply.state = "accepted";
    } catch {
      reply.state = "unknown";
    }
    await sql`update inbox_social_state set history=(select jsonb_agg(case when e->>'id'=${reply.id} then ${JSON.stringify(reply)}::jsonb else e end order by i) from jsonb_array_elements(history) with ordinality as parts(e,i)) where organization_id=${org} and id=${id} and simulation=${demo}`;
  }
}
