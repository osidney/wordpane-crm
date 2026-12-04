import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { proposalsEnabled } from "@/server/proposals/access";
import {
  listProposals,
  listProducts,
  proposalDetail,
  ProposalError,
} from "@/server/proposals/service";
import { ProposalWorkspace } from "@/components/proposals/workspace";
import { ProposalEditor } from "@/components/proposals/editor";
import { ProposalDetail } from "@/components/proposals/detail";
import { todayInBrazil } from "@/server/asaas/types";
import { z } from "zod";
export const dynamic = "force-dynamic";
type Query = {
  nova?: string;
  contactId?: string;
  id?: string;
  proposalId?: string;
  editar?: string;
  catalogo?: string;
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  const org = session.organizationId;
  if (!(await proposalsEnabled(org))) {
    if (canConfigure(session.role)) redirect("/settings/modules/proposals");
    notFound();
  }
  const q = await searchParams,
    id = q.id || q.proposalId;
  if (id) {
    if (!z.uuid().safeParse(id).success) notFound();
    const result = await proposalDetail(org, id).catch((error) => {
      if (error instanceof ProposalError && error.status === 404) notFound();
      throw error;
    });
    if (q.editar === "1" && result.proposal.status === "draft")
      return (
        <ProposalEditor
          key={id}
          initial={result.proposal}
          products={await listProducts(org)}
          today={todayInBrazil()}
        />
      );
    return (
      <ProposalDetail
        {...result}
        canManage={canConfigure(session.role)}
        today={todayInBrazil()}
      />
    );
  }
  if (q.nova === "1")
    return (
      <ProposalEditor
        key={q.contactId || "new"}
        contactId={q.contactId}
        products={await listProducts(org)}
        today={todayInBrazil()}
      />
    );
  const [list, products] = await Promise.all([
    listProposals(org, q.contactId || null),
    listProducts(org),
  ]);
  return (
    <ProposalWorkspace
      list={list}
      products={products}
      contactId={q.contactId}
      catalog={q.catalogo === "1"}
      today={todayInBrazil()}
    />
  );
}
