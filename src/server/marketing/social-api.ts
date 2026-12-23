import { instagramRuleSchema } from "@/lib/instagram-automations";
import { z } from "zod";
import { ZERNIO_BASE } from "@/server/zernio";
const ref = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const networks = [
  "instagram",
  "facebook",
  "twitter",
  "linkedin",
  "threads",
  "bluesky",
  "tiktok",
  "googlebusiness",
  "youtube",
  "pinterest",
] as const;
const account = z.object({
  id: ref,
  platform: z.enum(networks),
  name: z.string(),
  profile: ref.optional(),
});
export type Destination = z.infer<typeof account>;
const mediaUrl = z
  .string()
  .max(2048)
  .refine((v) => {
    if (!v) return true;
    try {
      const u = new URL(v);
      if (
        process.env.WORDPANE_LOCAL_SIMULATOR === "1" &&
        /^http:\/\/127\.0\.0\.1:3220\/api\/marketing\/social-assets\?id=[a-f0-9-]{36}$/.test(
          v,
        )
      )
        return true;
      return (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        u.hostname.includes(".") &&
        !u.hostname.endsWith(".local") &&
        !/^\d+\./.test(u.hostname)
      );
    } catch {
      return false;
    }
  });
export const publication = z.object({
  story: z.boolean().optional(),
  instagramAutomation: z
    .object({
      accountId: ref,
      ruleId: z.uuid().optional(),
      rule: instagramRuleSchema.refine(
        (rule) =>
          rule.postId === null && !rule.postIds?.length && !rule.futureOnly,
      ),
    })
    .optional(),
  caption: z.string().trim().min(1).max(4000),
  media: mediaUrl,
  extras: z.array(mediaUrl.nonempty()).max(9).optional(),
  title: z.string().trim().max(100).optional(),
  captions: z.record(ref, z.string().trim().max(4000)).optional(),
  boardIds: z
    .record(
      ref,
      z
        .string()
        .trim()
        .regex(/^\d{0,50}$/),
    )
    .optional(),
  type: z.enum(["image", "video"]),
  schedule: z.iso.datetime().nullable(),
  accounts: z
    .array(ref)
    .min(1)
    .max(16)
    .refine((a) => new Set(a).size === a.length),
});
export type Publication = z.infer<typeof publication>;
export class SocialFailure extends Error {}
// Somente recusas explícitas. Em timeout, conflito ou 5xx nunca deduzir que o post não foi criado.
export class PostRefused extends SocialFailure {}
async function request(
  token: string,
  path: string,
  post?: { id?: string; body?: unknown; method?: "PATCH" | "DELETE" },
  allowed = process.env.MARKETING_SOCIAL_WRITES === "1",
) {
  if (
    process.env.WORDPANE_LOCAL_SIMULATOR === "1" ||
    !token ||
    (post && (!allowed || process.env.MARKETING_SOCIAL_WRITES === "0"))
  )
    throw new SocialFailure("Operação externa indisponível.");
  // Publicações usam v2. As consultas de perfis e análises preservam os contratos v1.
  const base = path.startsWith("/posts")
    ? ZERNIO_BASE === "https://zernio.com/api/v1"
      ? "https://api.zernio.com/v2"
      : ZERNIO_BASE.replace(/\/api\/v1$/, "/v2")
    : ZERNIO_BASE;
  const r = await fetch(base + path, {
    method: post ? (post.method ?? "POST") : "GET",
    headers: {
      Authorization: "Bearer " + token,
      ...(post?.id ? { "Idempotency-Key": post.id } : {}),
      ...(post?.body ? { "Content-Type": "application/json" } : {}),
    },
    body: post ? JSON.stringify(post.body) : undefined,
    signal: AbortSignal.timeout(25000),
    cache: "no-store",
    redirect: "error",
  });
  if (
    post &&
    [400, 401, 402, 403, 404, 413, 415, 422, 429].includes(r.status)
  ) {
    const errors: Record<number, string> = {
      400: "Revise a mídia, a legenda e os campos exigidos pelas redes selecionadas.",
      401: "Confira a chave e reconecte a conta na Zernio.",
      402: "Verifique o plano ou saldo disponível na Zernio.",
      403: "Confira as permissões de publicação da chave e das contas selecionadas.",
      404: "A publicação ou conta não foi encontrada na Zernio.",
      413: "Reduza o tamanho da mídia e tente novamente.",
      415: "Formato de mídia não aceito pela rede.",
      422: "Revise as contas selecionadas e a compatibilidade da mídia.",
      429: "Limite de solicitações atingido. Aguarde alguns minutos.",
    };
    throw new PostRefused("Zernio (" + r.status + "). " + errors[r.status]);
  }
  if (!r.ok)
    throw new SocialFailure(
      r.status === 429
        ? "Limite de consultas atingido. Aguarde alguns minutos."
        : "Confira a autorização, os dados da publicação e as permissões da conta.",
    );
  return (await r.json()) as unknown;
}
export async function destinations(token: string) {
  const query = new URLSearchParams({
    platforms: networks.join(","),
    status: "connected",
    limit: "100",
  });
  const items = new Map<string, Destination>();
  for (let i = 0; i < 30; i++) {
    const page = z
      .object({
        accounts: z.array(
          z.object({
            _id: ref,
            platform: z.string(),
            isActive: z.boolean().optional(),
            enabled: z.boolean().optional(),
            needsReconnection: z.boolean().optional(),
            displayName: z.string().nullish(),
            username: z.string().nullish(),
            profileId: z.union([ref, z.object({ _id: ref })]).nullish(),
          }),
        ),
        pagination: z.object({ nextCursor: z.string().nullish() }).nullish(),
      })
      .parse(await request(token, "/accounts?" + query));
    for (const a of page.accounts) {
      if (a.isActive === false || a.enabled === false || a.needsReconnection)
        continue;
      const d = account.safeParse({
        id: a._id,
        name:
          (a.username || a.displayName || "Conta") + " · " + a._id.slice(-6),
        platform: a.platform,
        profile:
          typeof a.profileId === "string" ? a.profileId : a.profileId?._id,
      });
      if (d.success) items.set(d.data.id, d.data);
    }
    if (!page.pagination?.nextCursor) return [...items.values()];
    query.set("cursor", page.pagination.nextCursor);
  }
  throw new SocialFailure("Selecione uma chave com menos contas.");
}
export function buildPost(input: Publication, all: Destination[]) {
  const p = publication.parse(input);
  const extra = p.extras ?? [];
  if (extra.length && (!p.media || p.type !== "image"))
    throw new SocialFailure(
      "Inclua uma imagem principal para montar o carrossel.",
    );
  const platforms = p.accounts.map((id) => {
    const d = all.find((x) => x.id === id);
    if (!d) throw new SocialFailure("Selecione outra conta autorizada.");
    const platform = d.platform;
    if (
      p.story &&
      (platform !== "instagram" || extra.length || p.instagramAutomation)
    )
      throw new SocialFailure(
        "Use apenas contas do Instagram, uma mídia e nenhuma automação de comentários para publicar um Story.",
      );
    if (
      ["instagram", "tiktok", "youtube", "pinterest"].includes(platform) &&
      !p.media
    )
      throw new SocialFailure("Inclua mídia para " + platform + ".");
    if (["tiktok", "youtube"].includes(platform) && p.type !== "video")
      throw new SocialFailure("Selecione um vídeo para " + platform + ".");
    if (platform === "youtube" && !p.title)
      throw new SocialFailure("Informe o título do vídeo para o YouTube.");
    const limits: Partial<Record<Destination["platform"], number>> = {
      googlebusiness: 1,
      pinterest: 1,
      bluesky: 4,
      twitter: 4,
      linkedin: 9,
    };
    const limit = limits[platform] ?? 10;
    if (extra.length + 1 > limit)
      throw new SocialFailure(
        "Use até " + limit + " mídia(s) para " + platform + ".",
      );
    const customContent = p.captions?.[id];
    const boardId = p.boardIds?.[id];
    const platformOptions = p.story
      ? { contentType: "story" }
      : platform === "tiktok"
        ? { draft: true }
        : platform === "youtube"
          ? { title: p.title }
          : platform === "pinterest" && (boardId || p.title)
            ? {
                ...(boardId ? { boardId } : {}),
                ...(p.title ? { title: p.title } : {}),
              }
            : undefined;
    return {
      platform,
      accountId: id,
      ...(customContent ? { customContent } : {}),
      ...(platformOptions ? { platformOptions } : {}),
    };
  });
  if (p.schedule && Date.parse(p.schedule) < Date.now() + 60000)
    throw new SocialFailure("Agende com pelo menos um minuto de antecedência.");
  return {
    content: p.caption,
    platforms,
    ...(p.media
      ? {
          mediaItems: [p.media, ...extra].map((url) => ({ type: p.type, url })),
        }
      : {}),
    ...(p.schedule
      ? { scheduledFor: p.schedule, timezone: "UTC" }
      : { publishNow: true }),
  };
}
const leg = z.object({
  accountId: ref,
  status: z.string().max(60),
  platform: z.string().nullish().catch(null),
  platformPostId: z
    .string()
    .regex(/^\d{1,40}$/)
    .nullish()
    .catch(null),
  publishedAt: z.iso.datetime({ offset: true }).nullish().catch(null),
  platformPostUrl: z.string().nullish(),
  removedFromPlatformAt: z.string().nullish(),
});
const remotePost = z.object({
  id: ref,
  status: z.string(),
  externalId: z.string().nullish(),
  platforms: z.array(leg).default([]),
});
export type SocialTarget = {
  accountId: string;
  status: string;
  url?: string;
  instagramId?: string;
  publishedAt?: string;
};
function normalized(result: unknown, expectedId?: string) {
  const post = remotePost.parse(result);
  if (expectedId && post.id !== expectedId)
    throw new SocialFailure("Publicação divergente.");
  const targets: SocialTarget[] = post.platforms.map(
    ({
      accountId,
      status,
      platformPostUrl,
      removedFromPlatformAt,
      platformPostId,
      platform,
      publishedAt,
    }) => ({
      ...(status === "published" &&
      !removedFromPlatformAt &&
      platform === "instagram" &&
      platformPostId
        ? {
            instagramId: platformPostId,
            ...(publishedAt ? { publishedAt } : {}),
          }
        : {}),
      accountId,
      status,
      ...(platformPostUrl &&
      z.url({ protocol: /^https$/ }).safeParse(platformPostUrl).success
        ? { url: platformPostUrl }
        : {}),
    }),
  );
  const state = [
    "published",
    "partial",
    "failed",
    "scheduled",
    "cancelled",
    "canceled",
  ].includes(post.status)
    ? post.status
    : "processing";
  return { state, remote: post.id, targets };
}
export async function postStatus(
  token: string,
  id: string,
  body?: ReturnType<typeof buildPost>,
  allowed?: boolean,
) {
  ref.parse(id);
  if (body)
    return normalized(
      await request(
        token,
        "/posts",
        { id, body: { ...body, externalId: id } },
        allowed,
      ),
    );
  return normalized(await request(token, "/posts/" + id), id);
}
export async function recoverPost(token: string, id: string) {
  const result = await request(token, "/posts?externalId=" + ref.parse(id));
  const { data } = z
    .object({ data: z.array(remotePost).length(1) })
    .parse(result);
  if (data[0]?.externalId !== id)
    throw new SocialFailure("Identificador divergente.");
  return normalized(data[0]);
}
export async function changePost(
  token: string,
  remote: string,
  body: ReturnType<typeof buildPost> | null,
  allowed: boolean,
) {
  const path = "/posts/" + ref.parse(remote);
  if (!body) {
    z.object({ id: z.literal(remote), deleted: z.literal(true) }).parse(
      await request(token, path, { method: "DELETE" }, allowed),
    );
    return { state: "cancelled", remote, targets: [] };
  }
  if (!("scheduledFor" in body) || !body.scheduledFor)
    throw new SocialFailure("Escolha data e hora para reagendar.");
  return normalized(
    await request(
      token,
      path,
      { method: "PATCH", body: { ...body, mediaItems: body.mediaItems ?? [] } },
      allowed,
    ),
    remote,
  );
}
const daily = z.object({
  date: z.iso.date(),
  impressions: z.number().nullish(),
  views: z.number().nullish(),
  clicks: z.number().nullish(),
  engagement: z.number().nullish(),
  followersGained: z.number().nullish(),
});
const dashboard = z.object({
  daily: z.array(daily).nullish(),
  totals: z.object({
    impressions: z.number().nullish(),
    clicks: z.number().nullish(),
    engagementRate: z.number().nullish(),
    views: z.number().nullish(),
  }),
  followers: z.object({
    current: z.number().nullish(),
    gained: z.number().nullish(),
  }),
});
const best = z.object({
  slots: z.array(
    z.object({
      day_of_week: z.number().int().min(0).max(6),
      hour: z.number().int().min(0).max(23),
      avg_engagement: z.number(),
      post_count: z.number().positive(),
    }),
  ),
});
export async function organicStats(
  token: string,
  d: Destination,
  days: number,
) {
  if (!d.profile)
    throw new SocialFailure(
      "Esta conta não informa o perfil necessário para consultar métricas.",
    );
  const day = (n: number) =>
    new Date(Date.now() - 86400000 * n).toISOString().slice(0, 10);
  const q = new URLSearchParams({
    profileId: d.profile,
    platform: d.platform,
    fromDate: day(days - 1),
    toDate: day(0),
  });
  const read = async (start: number, end: number) => {
    const params = new URLSearchParams(q);
    params.set("fromDate", day(start));
    params.set("toDate", day(end));
    const result = dashboard.parse(
      await request(token, "/analytics/dashboard?" + params),
    );
    return {
      ...result,
      daily: (result.daily ?? []).sort((a, b) => a.date.localeCompare(b.date)),
    };
  };
  const data = await read(days - 1, 0);
  const [times, previous] = await Promise.all([
    request(token, "/analytics/best-time?accountId=" + d.id)
      .then((v) =>
        best.parse(v).slots.sort((a, b) => b.avg_engagement - a.avg_engagement),
      )
      .catch(() => []),
    read(days * 2 - 1, days).catch(() => null),
  ]);
  return { ...data, times, previous };
}

export function sampleOrganic(days: number, account: string) {
  const scale = account === "local-insta" ? 1 : 0.61;
  function period(offset: number) {
    const daily = Array.from({ length: days }, (_, i) => {
      const n = i - days + 1 - offset;
      const impressions = Math.round(
        scale *
          (1700 +
            n * 4 +
            470 * Math.sin(n * 0.8) +
            260 * Math.cos(n * 0.43) +
            (n === -6 ? 950 : 0)),
      );
      return {
        date: new Date(Date.now() + n * 86400000).toISOString().slice(0, 10),
        impressions,
        views: Math.round(impressions * (0.7 + 0.13 * Math.cos(n))),
        engagement: Math.round(
          impressions * (0.06 + 0.012 * Math.sin(n * 0.3)),
        ),
        clicks: Math.round(impressions * (0.018 + 0.007 * Math.cos(n * 0.7))),
        followersGained: Math.round(impressions / 250 + Math.sin(n) * 3),
      };
    });
    const sum = (key: Exclude<keyof (typeof daily)[number], "date">) =>
      daily.reduce((t, a) => t + a[key], 0);
    return {
      daily,
      totals: {
        impressions: sum("impressions"),
        views: sum("views"),
        clicks: sum("clicks"),
        engagementRate: (sum("engagement") * 100) / sum("impressions"),
      },
      followers: {
        current: Math.round(4360 * scale),
        gained: sum("followersGained"),
      },
    };
  }
  const now = period(0),
    previous = period(days);
  previous.followers.current -= now.followers.gained;
  return {
    ...now,
    previous,
    times: Array.from({ length: 35 }, (_, i) => ({
      day_of_week: i % 7,
      hour: 11 + Math.floor(i / 7) * 3,
      post_count: 1 + (i % 5),
      avg_engagement: Math.round(scale * (30 + 20 * Math.cos(i * 1.4) + i)),
    })).sort((a, b) => b.avg_engagement - a.avg_engagement),
  };
}
