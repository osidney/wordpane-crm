import { notFound } from "next/navigation";
import { z } from "zod";
import { BadgeCheck } from "lucide-react";
import { portalOrganization } from "@/server/customer-portal/access";
import { academyEnabled } from "@/server/academy/access";
import { getSql } from "@/lib/db";

export const dynamic = "force-dynamic";
export default async function Check({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const org = await portalOrganization();
  if (!org || !z.uuid().safeParse(id).success || !(await academyEnabled(org)))
    notFound();
  const [award] =
    await getSql()`select student,title,minutes,issued_at,signature from academy_certificate where organization_id=${org} and id=${id}`;
  if (!award) notFound();
  return (
    <main className="mx-auto my-10 grid max-w-xl justify-items-center gap-4 rounded-2xl border bg-card p-6 text-center [overflow-wrap:anywhere]">
      <BadgeCheck size={50} className="text-brand-text" />
      <h1 className="text-xl font-bold">Certificado válido</h1>
      <strong>{award.student}</strong>
      <p>Concluiu {award.title}</p>
      <p>
        {award.minutes} minutos · Emitido em{" "}
        {new Date(award.issued_at).toLocaleDateString("pt-BR", {
          timeZone: "America/Sao_Paulo",
        })}
      </p>
      {award.signature && <strong>{award.signature}</strong>}
      <small>Registro {id}</small>
    </main>
  );
}
