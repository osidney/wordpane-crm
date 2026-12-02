import { guest, list, row, str, type Row } from "./api";
function detail(v: unknown) {
  return row.safeParse(v).data ?? {};
}
function plain(v: unknown, max = 1500) {
  return str(v)
    .replace(/<[^>]*>/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, max);
}
function slug(v: unknown) {
  const s = str(v);
  return /^[\w-]+$/.test(s) ? s : null;
}
function price(r: Row) {
  const pricing = detail(r.pricing),
    type = str(pricing.type);
  if (type === "recurrent")
    return Object.entries(detail(pricing.recurrent)).flatMap(([period, v]) => {
      const p = detail(v);
      return p.enabled === true || p.enabled === 1 || p.enabled === "1"
        ? [{ period, price: str(p.price), setup: str(p.setup) }]
        : [];
    });
  const p = detail(pricing[type]);
  return ["free", "once"].includes(type)
    ? [{ period: type, price: str(p.price), setup: str(p.setup) }]
    : [];
}
export async function publicInfo(
  base: string,
  action: "catalog" | "search_articles" | "article",
  query: string,
  page: number,
  id?: number
) {
  if (action === "article") {
    const r = row.parse(await guest(base, "support/kb_article_get", { id }));
    if (Number(r.id) !== id) throw Error("article");
    return {
      title: plain(r.title),
      content: plain(r.content, 10000),
      url: slug(r.slug) ? base + "/support/kb/article/" + slug(r.slug) : null,
    };
  }
  if (action === "search_articles") {
    const d = list.parse(
      await guest(base, "support/kb_article_get_list", {
        search: query,
        page,
        per_page: 8,
      })
    );
    return {
      pages: d.pages,
      items: d.list.map((r) => ({ id: Number(r.id), title: plain(r.title) })),
    };
  }
  const [products, currency] = await Promise.all([
    guest(base, "product/get_list", { search: query, page, per_page: 8 }),
    guest(base, "currency/get", {}),
  ]);
  const d = list.parse(products);
  return {
    currency: str(row.parse(currency).code),
    pages: d.pages,
    items: d.list.map((r) => ({
      name: plain(r.title),
      description: plain(r.description),
      prices: price(r),
      url: slug(r.slug) ? base + "/order/" + slug(r.slug) : null,
    })),
  };
}
