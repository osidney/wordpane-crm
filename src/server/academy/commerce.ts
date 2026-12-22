import { z } from "zod";
import { getSql } from "@/lib/db";
import { CommerceError, type PlanData } from "@/lib/commerce";
import { todayInBrazil } from "@/server/asaas/types";
import { issue } from "@/server/commerce/service";
import type { PortalMember } from "@/server/customer-portal/access";
const coupon = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z0-9_-]{4,32})?$/);
const plan = z.string().min(1).max(200);
export const buy = z
  .object({
    plan,
    revision: z.uuid(),
    coupon,
    price: z.number().int().positive(),
  })
  .strict();
export const save = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("brand"),
    name: z.string().trim().max(80),
    headline: z.string().trim().max(220),
    accent: z.string().regex(/^#[\da-f]{6}$/i),
    banner: z.union([
      z.literal(""),
      z
        .url({ protocol: /^https$/ })
        .max(2048)
        .refine(
          (s) =>
            URL.canParse(s) && !new URL(s).username && !new URL(s).password,
        ),
    ]),
  }),
  z.object({
    action: z.literal("offer"),
    plan,
    enabled: z.boolean(),
    revision: z.uuid().nullable(),
    courses: z.array(z.uuid().toLowerCase()).min(1).max(100),
    coupon,
    percent: z.number().int().min(0).max(99),
    expires: z.iso.date().nullable(),
  }),
]);
export async function saveSchool(org: string, x: z.infer<typeof save>) {
  const sql = getSql();
  if (x.action === "brand") {
    await sql`insert into academy_brand(organization_id,name,headline,accent,banner) values(${org},${x.name},${x.headline},${x.accent},${x.banner}) on conflict(organization_id) do update set name=excluded.name,headline=excluded.headline,accent=excluded.accent,banner=excluded.banner`;
    return;
  }
  if (
    Boolean(x.percent) !== Boolean(x.coupon) ||
    new Set(x.courses).size !== x.courses.length
  )
    throw new CommerceError("Revise o cupom, desconto e os cursos.");
  await sql.begin(async (tx) => {
    const [p] =
      await tx`select data,published from commerce_plan where organization_id=${org} and id=${x.plan} for update`;
    if (
      !p ||
      (x.enabled &&
        (!p.published ||
          p.data.mode !== "direct" ||
          !p.data.automatic ||
          p.data.trialDays))
    )
      throw new CommerceError(
        "Escolha um plano publicado, com contratação direta, ativação por pagamento e sem período de teste.",
      );
    const rows =
      await tx`select id from academy_course where organization_id=${org} and id in ${tx(x.courses)} and (${!x.enabled} or data->>'published'='true') for share`;
    if (rows.length !== x.courses.length)
      throw new CommerceError("Confira a publicação dos cursos.");
    const [old] =
      await tx`select revision from academy_offer where organization_id=${org} and plan_id=${x.plan} for update`;
    if ((old?.revision ?? null) !== x.revision)
      throw new CommerceError("Oferta alterada. Atualize a página.");
    const [used] =
      await tx`select 1 from commerce_contract where organization_id=${org} and plan_id=${x.plan} limit 1`;
    const previous =
      await tx`select course_id from academy_package where organization_id=${org} and plan_id=${x.plan}`;
    if (
      used &&
      (previous.length !== rows.length ||
        previous.some((r) => !x.courses.includes(r.course_id)))
    )
      throw new CommerceError(
        "Este plano já possui contratos. Crie outro plano para um novo pacote.",
      );
    await tx`insert into academy_offer(organization_id,plan_id,enabled,coupon,percent,expires) values(${org},${x.plan},${x.enabled},${x.coupon},${x.percent},${x.expires}) on conflict(organization_id,plan_id) do update set enabled=excluded.enabled,coupon=excluded.coupon,percent=excluded.percent,expires=excluded.expires,revision=gen_random_uuid()`;
    if (!used) {
      await tx`delete from academy_package where organization_id=${org} and plan_id=${x.plan}`;
      await tx`insert into academy_package(organization_id,plan_id,course_id) select organization_id,${x.plan},id from academy_course where organization_id=${org} and id in ${tx(x.courses)}`;
    }
  });
}
export async function school(org: string) {
  const [brand] =
    await getSql()`select name,headline,accent,banner from academy_brand where organization_id=${org}`;
  return brand ?? null;
}
export async function offers(org: string) {
  return getSql()`select a.plan_id as id,a.revision,p.data->>'name' as name,p.data->>'cycle' as cycle,(p.data->>'price')::int as price,(p.data->>'setup')::int as setup,(p.data->>'term')::int as term,array_agg(c.data->>'title' order by c.data->>'title') as titles
from academy_offer a join commerce_plan p on p.organization_id=a.organization_id and p.id=a.plan_id join academy_package k on k.organization_id=a.organization_id and k.plan_id=a.plan_id join academy_course c on c.organization_id=a.organization_id and c.id=k.course_id
where a.organization_id=${org} and a.enabled and p.published and p.data->>'mode'='direct' and p.data->>'automatic'='true' and p.data->>'trialDays'='0'
group by a.plan_id,a.revision,p.data having bool_and(c.data->>'published'='true') order by name`;
}
export async function checkout(m: PortalMember, x: z.infer<typeof buy>) {
  const [o] =
    await getSql()`select a.coupon,a.percent,a.expires::text,p.data,array(select c.data->>'title' from academy_package k join academy_course c on c.organization_id=k.organization_id and c.id=k.course_id where k.organization_id=a.organization_id and k.plan_id=a.plan_id order by 1) as titles from academy_offer a join commerce_plan p on p.organization_id=a.organization_id and p.id=a.plan_id where a.organization_id=${m.org} and a.plan_id=${x.plan} and a.revision=${x.revision} and a.enabled and p.published`;
  if (
    !o ||
    !o.titles.length ||
    m.role !== "manager" ||
    o.data.mode !== "direct" ||
    !o.data.automatic ||
    o.data.trialDays ||
    x.price !== o.data.price
  )
    throw new CommerceError("Atualize o catálogo antes de contratar.");
  if (
    x.coupon &&
    (x.coupon !== o.coupon || (o.expires && o.expires < todayInBrazil()))
  )
    throw new CommerceError("Cupom inválido ou expirado.");
  const price = x.coupon
    ? Math.round((x.price * (100 - o.percent)) / 100)
    : x.price;
  if (price < 1) throw new CommerceError("Desconto indisponível.");
  return issue({
    org: m.org,
    actorId: "portal:" + m.id,
    contactId: m.contactId,
    planId: x.plan,
    portal: true,
    start: todayInBrazil(),
    price,
    academy: {
      titles: o.titles,
      revision: x.revision,
      plan: o.data as PlanData,
      coupon: x.coupon,
    },
  });
}
