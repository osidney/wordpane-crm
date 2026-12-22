"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { commerceViewer, orders } from "./admin";
import { issue, actor } from "./service";
import { getSql } from "@/lib/db";
import {
  CommerceError,
  planSchema,
  variables,
  fillModel,
} from "@/lib/commerce";
import { todayInBrazil } from "@/server/asaas/types";

const id = z.string().min(1).max(140);
const page = z.number().int().min(1).max(99999);
const command = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("plan"),
    id: id.optional(),
    data: planSchema,
    published: z.boolean(),
  }),
  z.object({
    kind: z.literal("model"),
    id: id.optional(),
    name: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(30000),
  }),
  z.object({
    kind: z.literal("issue"),
    contactId: id,
    planId: id,
    start: z.iso.date(),
    external: id.optional(),
    externalPage: page.optional(),
    parent: id.optional(),
    approval: id.optional(),
    price: z.number().int().positive().max(999999999).optional(),
  }),
  z.object({
    kind: z.literal("change"),
    id,
    state: z.enum(["active", "cancelled", "ended"]),
  }),
]);
export async function searchClients(query: string) {
  const viewer = await commerceViewer();
  if (!viewer || typeof query !== "string") return [];
  return [
    ...(await getSql()<{ id: string; name: string; phone: string | null }[]>`
 select id,name,phone from contact where organization_id=${viewer.organizationId} and archived_at is null
 and (name ilike ${"%" + query.slice(0, 100) + "%"} or phone ilike ${"%" + query.slice(0, 100) + "%"})
 order by name,id limit 40`),
  ];
}
export async function listExternal(contact: string, n: number) {
  const viewer = await commerceViewer();
  if (!viewer || !id.safeParse(contact).success || !page.safeParse(n).success)
    return null;
  try {
    return await orders(viewer.organizationId, contact, n);
  } catch {
    return null;
  }
}
export async function manage(
  input: z.input<typeof command>,
): Promise<string | null> {
  const viewer = await commerceViewer();
  if (!viewer) return "Acesso indisponível.";
  const parsed = command.safeParse(input);
  if (!parsed.success)
    return (
      parsed.error.issues.find((i) => i.code === "custom")?.message ||
      "Confira os campos, valores e prazos informados."
    );
  const op = parsed.data,
    org = viewer.organizationId,
    sql = getSql();
  try {
    if (op.kind === "plan") {
      if (
        op.data.templateId &&
        !(
          await sql`select 1 from commerce_template where organization_id=${org} and id=${op.data.templateId}`
        ).length
      )
        throw new CommerceError("Modelo indisponível.");
      if (op.id) {
        const result =
          await sql`update commerce_plan set data=${JSON.stringify(op.data)}::text::jsonb,published=${op.published},updated_at=now() where organization_id=${org} and id=${op.id} returning id`;
        if (!result.length) throw new CommerceError("Plano não encontrado.");
      } else
        await sql`insert into commerce_plan(organization_id,data,published) values(${org},${JSON.stringify(op.data)}::text::jsonb,${op.published})`;
    } else if (op.kind === "model") {
      fillModel(
        op.body,
        Object.fromEntries(variables.map((k) => [k, "valor"])) as Record<
          (typeof variables)[number],
          string
        >,
      );
      if (op.id) {
        const result =
          await sql`update commerce_template set name=${op.name},body=${op.body},revision=revision+1,updated_at=now() where organization_id=${org} and id=${op.id} returning id`;
        if (!result.length) throw new CommerceError("Modelo não encontrado.");
      } else
        await sql`insert into commerce_template(organization_id,name,body) values(${org},${op.name},${op.body})`;
    } else if (op.kind === "issue") {
      if (
        op.external &&
        !(await orders(org, op.contactId, op.externalPage ?? 1)).items.some(
          (i) => i.id === op.external,
        )
      )
        throw new CommerceError("Serviço não localizado para este contato.");
      if (op.start < todayInBrazil() && !op.external)
        throw new CommerceError(
          "Para novos contratos, escolha hoje ou uma data futura.",
        );
      if ([op.parent, op.external, op.approval].filter(Boolean).length > 1)
        throw new CommerceError("Selecione uma única origem.");
      await issue({ ...op, org, actorId: viewer.userId });
    } else {
      await sql.begin(async (tx) => {
        await actor(tx, viewer.userId);
        const [record] = await tx`update commerce_contract set state=${op.state}
      where organization_id=${org} and id=${op.id} and (
       (${op.state}='active' and state='accepted' and starts_on<=${todayInBrazil()}::date and ends_on>${todayInBrazil()}::date)
       or (${op.state}='ended' and state in ('accepted','active'))
       or (${op.state}='cancelled' and state in ('pending','requested','accepted','active'))) returning id`;
        if (!record)
          throw new CommerceError(
            "Verifique a vigência e a situação atual do contrato.",
          );
      });
    }
  } catch (err) {
    return err instanceof CommerceError
      ? err.message
      : "Não foi possível concluir. Confira os dados e tente novamente.";
  }
  revalidatePath("/servicos");
  revalidatePath("/contratos");
  revalidatePath("/portal");
  return null;
}
