import { it, vi, expect, afterEach } from "vitest";
import {
  call,
  feed,
  networks,
  mutation,
  reviews,
  schema,
  type Query,
} from "@/server/marketing/community-api";
import {
  signal,
  commentNetworks,
  type Network,
} from "@/lib/marketing-community";
vi.mock("@/server/zernio", () => ({ ZERNIO_BASE: "https://fake.invalid" }));
const account: Network = {
  id: "my",
  platform: "instagram",
  profile: "p",
  label: "test",
};
const q: Query = {
  section: "comments",
  account: "my",
  confirmed: true,
  action: { kind: "rule", keyword: "quero", message: "oi" },
};
const entry = { id: "it", author: "Nome", text: "Quanto custa?", at: "" };
const reply: Query = {
  ...q,
  action: { kind: "reply", id: "it", message: "Olá" },
};
const empty = { rules: [], items: [] };
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it.each(commentNetworks)(
  "cria regra pausada com frase exata em %s",
  (platform) => {
    const r = mutation(q, { ...account, platform }, empty);
    expect(r.body).toMatchObject({
      keywords: ["quero"],
      matchMode: "exact",
      isActive: false,
    });
    const dm = platform === "instagram" || platform === "facebook";
    expect(r.body).toHaveProperty(dm ? "dmMessage" : "commentReply", "oi");
    expect(r.body).not.toHaveProperty(dm ? "commentReply" : "dmMessage");
  },
);
it("não aceita regra vazia, duplicada, caminho inseguro ou outra conta", () => {
  expect(
    schema.safeParse({ ...q, action: { ...q.action, keyword: " " } }).success,
  ).toBe(false);
  expect(schema.safeParse({ ...q, account: ".." }).success).toBe(false);
  expect(() =>
    mutation(q, account, {
      items: [],
      rules: [
        {
          keywords: ["QUERO"],
          active: true,
          reply: "test",
          id: "1",
          name: "x",
        },
      ],
    }),
  ).toThrow();
  expect(() => mutation({ ...q, confirmed: false }, account, empty)).toThrow();
  expect(() => mutation({ ...q, account: "other" }, account, empty)).toThrow();
  expect(() =>
    mutation(
      { ...q, action: { kind: "toggle", id: "other", active: true } },
      account,
      empty,
    ),
  ).toThrow();
});
it("revalida resposta, post e menção", () => {
  expect(
    mutation({ ...reply, post: "urn:li:1" }, account, { items: [entry] }),
  ).toMatchObject({
    path: "/inbox/comments/urn%3Ali%3A1",
    body: { commentId: "it", accountId: "my" },
  });
  expect(() =>
    mutation({ ...reply, section: "reviews" }, account, {
      items: [{ ...entry, reply: "Já respondido" }],
    }),
  ).toThrow();
  expect(
    mutation({ ...reply, section: "mentions" }, account, {
      items: [{ ...entry, media: "media", comment: "comment" }],
    }),
  ).toMatchObject({
    path: "/inbox/mentions/reply",
    body: { mediaId: "media", commentId: "comment" },
  });
});
it("isola contas por rede e autorização", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        accounts: [
          { _id: "a", platform: "googlebusiness" },
          { _id: "b", platform: "instagram", profileId: { _id: "p" } },
          { _id: "c", platform: "facebook", isActive: false },
        ],
      }),
    ),
  );
  expect((await networks("k", "comments")).map((a) => a.id)).toEqual(["b"]);
  expect((await networks("k", "reviews")).map((a) => a.id)).toEqual(["a"]);
});
it("consulta avaliações, desempenho e ficha com simulação da API", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      Response.json(
        url.includes("location-details")
          ? { title: "Empresa" }
          : url.includes("performance")
            ? { metrics: { CALL_CLICKS: { total: 44 } } }
            : {
                accountId: "my",
                reviews: [
                  {
                    id: "it",
                    comment: "texto",
                    rating: 2,
                    reviewer: { displayName: "Ana" },
                  },
                ],
                averageRating: 4.5,
                totalReviewCount: 16,
              },
      ),
    ),
  );
  const f = await feed("k", account, {
    section: "reviews",
    action: { kind: "read" },
  });
  expect(f.stats?.[2]?.label).toBe("44");
  expect(f.business?.name).toBe("Empresa");
  expect(signal(f.items[0]!)).toBe("Atenção");
  expect(signal(entry)).toBe("Oportunidade");
  expect(mutation({ ...reply, section: "reviews" }, account, f).path).toBe(
    "/accounts/my/gmb-reviews/it/reply",
  );
  await expect(reviews("k", { ...account, id: "other" })).rejects.toThrow();
});
it("bloqueia gravações e toda chamada no simulador", async () => {
  const fn = vi.fn();
  vi.stubGlobal("fetch", fn);
  vi.stubEnv("MARKETING_COMMUNITY_WRITES", "0");
  await expect(call("key", "/fake", {}, "POST")).rejects.toThrow();
  vi.stubEnv("MARKETING_COMMUNITY_WRITES", "1");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  await expect(call("key", "/fake")).rejects.toThrow();
  await expect(call("key", "/fake", {}, "POST")).rejects.toThrow();
  expect(fn).not.toHaveBeenCalled();
});
it("preserva dias e serviços da unidade ao preparar mudanças", async () => {
  const { businessChange } = await import("@/server/marketing/community-api");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  const monday = {
    openDay: "MONDAY",
    closeDay: "MONDAY",
    openTime: "08:00",
    closeTime: "11:00",
  };
  const original = { structuredServiceItem: { serviceTypeId: "original" } };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        regularHours: { periods: [monday] },
        services: [original],
        categories: { primaryCategory: { name: "categories/demo" } },
      }),
    ),
  );
  const a = { ...account, platform: "googlebusiness" };
  const hours = await businessChange("k", a, {
    ...q,
    section: "reviews",
    action: { kind: "hours", day: "TUESDAY", start: "10:00", end: "13:00" },
  });
  expect(hours.body.regularHours?.periods[0]).toEqual(monday);
  const services = await businessChange("k", a, {
    ...q,
    section: "reviews",
    action: { kind: "service", message: "Atendimento" },
  });
  expect(services.body.serviceItems?.[0]).toEqual(original);
});

it("mantém o perfil de origem com dez contas e IDs de comentário iguais", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  const accounts = Array.from({ length: 10 }, (_, n) => ({
    _id: "ig" + n,
    platform: "instagram",
    username: "marca" + n,
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const id = new URL(url).searchParams.get("accountId");
      if (url.includes("/accounts?"))
        return Response.json({
          accounts: [
            ...accounts,
            {
              _id: "desconectado",
              platform: "instagram",
              needsReconnection: true,
            },
          ],
        });
      return Response.json({
        accountId: id,
        comments: [
          { id: "it", message: "oi", accountId: id },
          { id: "oculto", isHidden: true },
          { id: "outro", accountId: "outra-marca" },
          {
            id: "ok",
            replies: [{ message: "Já respondido", from: { isOwner: true } }],
          },
        ],
      });
    }),
  );
  const list = await networks("teste", "comments");
  expect(list).toHaveLength(10);
  for (const a of list) {
    const input = { ...reply, account: a.id, post: "post-" + a.id };
    const f = await feed("teste", a, input);
    expect(f.items.map((i) => i.id)).toEqual(["it", "ok"]);
    expect(f.items[1]?.reply).toBe("Já respondido");
    expect(mutation(input, a, f)).toMatchObject({
      path: "/inbox/comments/post-" + a.id,
      body: { accountId: a.id, commentId: "it" },
    });
    expect(() => mutation(input, { ...a, id: "outro" }, f)).toThrow();
  }
});
it("preserva posts sem imagem e ignora contas de terceiros",async()=>{
vi.stubEnv("WORDPANE_LOCAL_SIMULATOR","0")
vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:[{id:"p",accountId:"my",content:"Post sem mídia",commentCount:2},{id:"outro",accountId:"privado"}]})))
const result=await feed("teste",{...account,profile:""},{...q,action:{kind:"read"}})
expect(result.posts).toEqual([{id:"p",label:"Post sem mídia · 2",count:2,picture:undefined}])
})
