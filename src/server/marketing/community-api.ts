import { z } from "zod";
import { ZERNIO_BASE } from "@/server/zernio";
import {
  weekdays,
  commentNetworks,
  privateReply,
  type Network,
  type Feed,
  type Area,
} from "@/lib/marketing-community";
const val = z.string().trim().min(1);
const segment = val
  .max(420)
  .refine((x) => x !== "." && x !== ".." && !x.includes("/"));
const url = z.url({ protocol: /^https$/ }).max(2000);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const action = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("read") }),
  z.object({ kind: z.literal("monitor"), active: z.boolean() }),
  z.object({ kind: z.literal("reply"), id: segment, message: val.max(1000) }),
  z.object({
    kind: z.literal("hours"),
    day: z.enum(weekdays),
    start: clock,
    end: clock,
  }),
  z.object({ kind: z.literal("service"), message: val.max(120) }),
  z.object({ kind: z.literal("description"), message: val.max(750) }),
  z.object({ kind: z.literal("photo"), message: url }),
  z.object({ kind: z.literal("site"), message: url }),
  z.object({
    kind: z.literal("rule"),
    keyword: val.max(64),
    message: val.max(500),
  }),
  z.object({ kind: z.literal("toggle"), id: segment, active: z.boolean() }),
  z.object({ kind: z.literal("ai"), id: segment }),
]);
export const schema = z.object({
  section: z.enum(["comments", "reviews", "mentions"]),
  key: val.max(80).optional(),
  account: segment.optional(),
  post: segment.optional(),
  cursor: val.max(2000).optional(),
  preview: z.boolean().optional(),
  confirmed: z.boolean().optional(),
  action,
});
export type Query = z.infer<typeof schema>;
const obj = z.record(z.string(), z.unknown());
function record(v: unknown) {
  return obj.safeParse(v).data ?? {};
}
function array(v: unknown) {
  return z.array(obj).parse(v);
}
const str = (v: unknown) => (typeof v === "string" ? v : "");
const optionalList = (v: unknown) => (Array.isArray(v) ? v.map(record) : []);
const optional = (v: unknown) => url.safeParse(v).data;
export function inboxCommentRepliesEnabled() {
  return (
    process.env.MARKETING_COMMUNITY_WRITES === "1" ||
    process.env.INBOX_COMMENT_REPLIES === "1"
  );
}
export async function sendInboxComment(
  token: string,
  accountId: string,
  post: string,
  commentId: string,
  message: string,
  direct: boolean,
) {
  if (!inboxCommentRepliesEnabled()) throw Error();
  const base = "/inbox/comments/" + encodeURIComponent(segment.parse(post));
  const id = segment.parse(commentId);
  const data = {
    accountId: val.parse(accountId),
    message: val.max(1000).parse(message),
  };
  return request(
    token,
    direct ? base + "/" + encodeURIComponent(id) + "/private-reply" : base,
    {},
    "POST",
    direct ? data : { ...data, commentId: id },
  );
}
export async function call(
  token: string,
  path: string,
  params: Record<string, string> = {},
  method = "GET",
  body?: unknown,
) {
  if (method !== "GET" && process.env.MARKETING_COMMUNITY_WRITES !== "1")
    throw Error();
  return request(token, path, params, method, body);
}
async function request(
  token: string,
  path: string,
  params: Record<string, string> = {},
  method = "GET",
  body?: unknown,
) {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1" || !token) throw Error();
  const r = await fetch(
    ZERNIO_BASE + path + "?" + new URLSearchParams(params),
    {
      method,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  if (!r.ok) throw Error();
  const result = obj.parse(await r.json());
  if (result.success === false || result.error) throw Error();
  return result;
}
export async function networks(token: string, area: Area) {
  const types =
    area === "reviews"
      ? ["googlebusiness"]
      : area === "comments"
        ? commentNetworks
        : [
            "instagram",
            "linkedin",
            "facebook",
            "threads",
            "twitter",
            "tiktok",
            "youtube",
          ];
  let cursor = "";
  const result: Network[] = [];
  for (let p = 0; p < 40; p++) {
    const d = await call(token, "/accounts", {
      platforms: types.join(","),
      status: "connected",
      limit: "100",
      ...(cursor ? { cursor } : {}),
    });
    for (const a of array(d.accounts)) {
      const platform = str(a.platform);
      if (
        !types.includes(platform) ||
        a.isActive === false ||
        a.enabled === false ||
        a.needsReconnection === true
      )
        continue;
      const id = segment.parse(a._id);
      result.push({
        platform,
        id,
        label:
          (str(a.displayName) || str(a.username) || platform) +
          " · " +
          (platform === "googlebusiness"
            ? "Perfil da Empresa no Google"
            : platform) +
          " · " +
          id.slice(-5),
        profile: str(a.profileId) || str(record(a.profileId)._id),
      });
    }
    cursor = str(record(d.pagination).nextCursor);
    if (!cursor) return result;
  }
  throw Error();
}
const acct = (a: Network) =>
  "/accounts/" + encodeURIComponent(segment.parse(a.id));
export async function reviews(
  token: string,
  a: Network,
  cursor?: string,
): Promise<Feed> {
  const d = await call(token, acct(a) + "/gmb-reviews", {
    pageSize: "50",
    ...(cursor ? { pageToken: cursor } : {}),
  });
  if (d.accountId && d.accountId !== a.id) throw Error();
  const items = array(d.reviews).map((r) => ({
    id: segment.parse(r.id),
    at: str(r.createTime),
    text: str(r.comment),
    picture: optional(record(r.reviewer).profilePhotoUrl),
    author: str(record(r.reviewer).displayName) || "Anônimo",
    rating:
      Number(r.rating) ||
      Math.max(
        0,
        ["", "ONE", "TWO", "THREE", "FOUR", "FIVE"].indexOf(str(r.starRating)),
      ) ||
      0,
    reply: str(record(r.reviewReply).comment),
  }));
  return {
    items,
    next: str(d.nextPageToken),
    stats: [
      { id: "Nota média", label: String(d.averageRating ?? "—") },
      { id: "Avaliações", label: String(d.totalReviewCount ?? "—") },
    ],
  };
}
export async function feed(token: string, a: Network, q: Query): Promise<Feed> {
  const base = { accountId: a.id },
    paging = {
      ...base,
      limit: "25",
      ...(q.cursor ? { cursor: q.cursor } : {}),
    };
  if (q.section === "reviews") {
    const out = await reviews(token, a, q.cursor);
    if (q.action.kind !== "read") return out;
    const [info, perf] = await Promise.all([
      call(token, acct(a) + "/gmb-location-details", {
        readMask: "title,profile,websiteUri,regularHours,serviceItems,metadata",
      }).catch(() => null),
      call(token, "/analytics/googlebusiness/performance", {
        ...base,
        metrics: "CALL_CLICKS,WEBSITE_CLICKS,BUSINESS_DIRECTION_REQUESTS",
        fromDate: new Date(Date.now() - 30 * 86400000)
          .toISOString()
          .slice(0, 10),
        toDate: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
      }).catch(() => null),
    ]);
    if (!info || !perf)
      out.warning =
        "Alguns dados do perfil ou de desempenho estão indisponíveis.";
    if (info) {
      out.business = {
        name: str(info.title) || a.label,
        site: str(info.websiteUri),
        description: str(record(info.profile).description),
        reviewUrl: optional(record(info.location).reviewUrl),
        hours: array(record(info.regularHours).periods ?? []).map((h) => {
          const day = [
            "MONDAY",
            "TUESDAY",
            "WEDNESDAY",
            "THURSDAY",
            "FRIDAY",
            "SATURDAY",
            "SUNDAY",
          ].indexOf(str(h.openDay));
          return (
            (["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"][day] ?? "Dia") +
            " " +
            str(h.openTime) +
            " – " +
            str(h.closeTime)
          );
        }),
        services: array(info.serviceItems ?? [])
          .map(
            (s) =>
              str(record(record(s.freeFormServiceItem).label).displayName) ||
              str(record(s.structuredServiceItem).description) ||
              str(record(s.structuredServiceItem).serviceTypeId),
          )
          .filter(Boolean),
      };
    }
    if (perf)
      for (const [k, id] of Object.entries({
        CALL_CLICKS: "Cliques para ligar",
        WEBSITE_CLICKS: "Cliques no site",
        BUSINESS_DIRECTION_REQUESTS: "Rotas",
      }))
        out.stats!.push({
          id,
          label: String(record(record(perf.metrics)[k]).total ?? "—"),
        });
    return out;
  }
  if (q.section === "mentions") {
    const d = await call(token, "/inbox/mentions", paging);
    return {
      items: array(d.data)
        .filter((i) => i.accountId === a.id)
        .map((i) => ({
          id: segment.parse(i.id),
          media: str(i.mediaId),
          comment: str(i.commentId),
          text: str(i.content),
          at: str(i.publishedAt),
          picture: optional(i.authorPicture),
          author: str(i.authorName) || str(i.authorUsername) || "Perfil",
          url: optional(i.permalink),
          blocked: a.platform !== "instagram" || !i.mediaId,
        })),
      next: str(record(d.pagination).cursor),
    };
  }
  if (q.post) {
    const d = await call(
      token,
      "/inbox/comments/" + encodeURIComponent(q.post),
      paging,
    );
    if (d.accountId && d.accountId !== a.id) throw Error();
    return {
      items: array(d.comments)
        .filter(
          (i) => i.isHidden !== true && (!i.accountId || i.accountId === a.id),
        )
        .map((i) => ({
          id: segment.parse(i.id),
          author:
            str(record(i.from).name) ||
            str(record(i.from).username) ||
            "Perfil",
          text: str(i.message),
          at: str(i.createdTime),
          picture: optional(record(i.from).picture),
          reply:
            str(record(i.reply).message) ||
            str(
              record(
                optionalList(record(i.replies).data ?? i.replies).find(
                  (r) => record(r.from).isOwner === true,
                ),
              ).message,
            ) ||
            undefined,
          url: optional(i.url),
          own: record(i.from).isOwner === true,
          blocked: i.canReply === false || record(i.from).isOwner === true,
        })),
      next: str(record(d.pagination).cursor),
    };
  }
  const [posts, auto] = await Promise.all([
    call(token, "/inbox/comments", paging),
    a.profile
      ? call(token, "/comment-automations", { profileId: a.profile }).catch(
          () => null,
        )
      : null,
  ]);
  const list = array(posts.data)
    .filter((i) => i.accountId === a.id)
    .map((i) => ({
      id: segment.parse(i.id),
      count: typeof i.commentCount === "number" ? i.commentCount : undefined,
      picture:
        optional(i.thumbnailUrl) ||
        optional(record(optionalList(i.mediaItems)[0]).thumbnailUrl) ||
        optional(record(optionalList(i.mediaItems)[0]).url),
      label:
        (str(i.content) || "Publicação sem legenda").slice(0, 140) +
        " · " +
        String(i.commentCount ?? 0),
    }));
  return {
    items: [],
    posts: list,
    next: str(record(posts.pagination).nextCursor),
    warning: auto
      ? undefined
      : "Regras indisponíveis. Confira o perfil e as permissões da Zernio.",
    rules: auto
      ? array(auto.automations)
          .filter(
            (i) =>
              i.accountId === a.id && (!i.trigger || i.trigger === "comment"),
          )
          .map((i) => ({
            id: segment.parse(i.id),
            name: str(i.name),
            keywords: z.array(z.string()).parse(i.keywords ?? []),
            active: i.isActive === true,
            reply: str(i.dmMessage) || str(i.commentReply),
          }))
      : undefined,
  };
}
export function mutation(q: Query, a: Network, f: Feed) {
  const op = q.action;
  const post = (path: string, body: unknown, method = "POST") => ({
    path,
    method,
    body,
  });
  if (!q.confirmed || a.id !== q.account) throw Error();
  if (op.kind === "reply") {
    const item = f.items.find((i) => i.id === op.id);
    if (!item || item.blocked || item.reply) throw Error();
    if (q.section === "reviews")
      return post(
        acct(a) + "/gmb-reviews/" + encodeURIComponent(op.id) + "/reply",
        { comment: op.message },
      );
    const data = { accountId: a.id, message: op.message };
    if (q.section === "mentions" && item.media && a.platform === "instagram")
      return post("/inbox/mentions/reply", {
        ...data,
        mediaId: item.media,
        ...(item.comment ? { commentId: item.comment } : {}),
      });
    if (q.section === "comments" && q.post)
      return post("/inbox/comments/" + encodeURIComponent(q.post), {
        ...data,
        commentId: op.id,
      });
  }
  if (q.section === "comments" && a.profile && f.rules) {
    if (op.kind === "rule") {
      if (
        f.rules.some(
          (r) =>
            r.keywords.length === 0 ||
            r.keywords.some(
              (k) => k.toLowerCase() === op.keyword.toLowerCase(),
            ),
        )
      )
        throw Error();
      return post("/comment-automations", {
        accountId: a.id,
        profileId: a.profile,
        name: "WordPane · " + op.keyword,
        keywords: [op.keyword],
        matchMode: "exact",
        isActive: false,
        ...(privateReply(a.platform)
          ? { dmMessage: op.message }
          : { commentReply: op.message }),
      });
    }
    if (
      op.kind === "toggle" &&
      f.rules.some(
        (r) =>
          r.id === op.id &&
          r.active !== op.active &&
          r.name.startsWith("WordPane · "),
      )
    )
      return post(
        "/comment-automations/" + encodeURIComponent(op.id),
        { isActive: op.active },
        "PATCH",
      );
  }
  if (q.section === "reviews") {
    if (op.kind === "photo")
      return post(acct(a) + "/gmb-media", {
        sourceUrl: op.message,
        mediaFormat: "PHOTO",
      });
    if (op.kind === "description" || op.kind === "site")
      return post(
        acct(a) + "/gmb-location-details",
        op.kind === "site"
          ? { updateMask: "websiteUri", websiteUri: op.message }
          : {
              updateMask: "profile.description",
              profile: { description: op.message },
            },
        "PUT",
      );
  }
  throw Error();
}

// Google replaces the full collection. Merge only into a fresh, complete snapshot.
export async function businessChange(token: string, a: Network, q: Query) {
  const op = q.action;
  if (
    !q.confirmed ||
    a.id !== q.account ||
    q.section !== "reviews" ||
    a.platform !== "googlebusiness"
  )
    throw Error();
  const path = acct(a) + "/gmb-location-details";
  if (op.kind === "hours") {
    const info = await call(token, path, { readMask: "regularHours" });
    const periods = array(record(info.regularHours).periods);
    const today = periods.filter((p) => p.openDay === op.day);
    if (
      today.length > 1 ||
      periods.some((p) => p.openDay !== p.closeDay) ||
      op.start >= op.end
    )
      throw Error();
    return {
      path,
      method: "PUT",
      body: {
        updateMask: "regularHours",
        regularHours: {
          periods: [
            ...periods.filter((p) => p.openDay !== op.day),
            {
              openDay: op.day,
              closeDay: op.day,
              openTime: op.start,
              closeTime: op.end,
            },
          ],
        },
      },
    };
  }
  if (op.kind === "service") {
    const [info, all] = await Promise.all([
      call(token, path, { readMask: "categories" }),
      call(token, acct(a) + "/gmb-services"),
    ]);
    const category = val.parse(
      record(record(info.categories).primaryCategory).name,
    );
    const current = array(all.services);
    if (
      current.some(
        (i) =>
          str(
            record(record(i.freeFormServiceItem).label).displayName,
          ).toLowerCase() === op.message.toLowerCase(),
      )
    )
      throw Error();
    return {
      path: acct(a) + "/gmb-services",
      method: "PUT",
      body: {
        serviceItems: [
          ...current,
          {
            freeFormServiceItem: {
              category,
              label: { displayName: op.message },
            },
          },
        ],
      },
    };
  }
  throw Error();
}
