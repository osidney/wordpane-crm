export const socialPath = "/redes-sociais";
export const socialSections = [
  "criar",
  "calendario",
  "biblioteca",
  "aprovacoes",
  "desempenho",
  "visao-geral",
  "comentarios",
  "mencoes",
  "avaliacoes",
  "equipe",
  "contas",
] as const;
export type SocialSection = (typeof socialSections)[number];
export function socialSection(value: unknown): SocialSection {
  return socialSections.find((s) => s === value) ?? "visao-geral";
}
export function socialLink(section: SocialSection, key?: string) {
  const query = new URLSearchParams({ section });
  if (key) query.set("keyId", key);
  return socialPath + "?" + query;
}
export function legacySocialLink(
  q: Record<string, string | string[] | undefined>,
) {
  const map = {
    social: "criar",
    comments: "comentarios",
    mentions: "mencoes",
    reviews: "avaliacoes",
  } as const;
  const section = Object.entries(map).find(([id]) => id === q.section)?.[1];
  if (!section || q.adsError) return null;
  const params = new URLSearchParams({
    section: q.post ? "biblioteca" : q.job ? "equipe" : section,
  });
  for (const k of ["post", "job", "keyId", "days"])
    if (typeof q[k] === "string") params.set(k, q[k]);
  return socialPath + "?" + params;
}
type Item = {
  state: string;
  document: { schedule?: string | null };
  instagram_status?: string | null;
};
export function editorialSummary<T extends Item>(entries: T[]) {
  const scheduled = entries.filter((e) => e.state === "scheduled");
  const next = scheduled
    .filter(
      (e) =>
        e.document.schedule && Number.isFinite(Date.parse(e.document.schedule)),
    )
    .sort(
      (a, b) =>
        Date.parse(a.document.schedule!) - Date.parse(b.document.schedule!),
    );
  return {
    scheduled: scheduled.length,
    next: next.slice(0, 4),
    published: entries.filter((e) => e.state === "published").length,
    drafts: entries.filter((e) => e.state === "draft").length,
    review: entries.filter(
      (e) =>
        ["client_changes", "failed", "unknown", "partial"].includes(e.state) ||
        ["unconfirmed", "blocked"].includes(e.instagram_status ?? ""),
    ),
  };
}
