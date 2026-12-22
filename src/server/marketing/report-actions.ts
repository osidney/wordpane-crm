"use server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSql } from "@/lib/db";
import { marketingOwner, filters } from "./access";
import { archives, makeReport, shareReport } from "./reports";
import type { Provider } from "@/lib/marketing";
export async function reportsAction(
  operation: "create" | "list" | "share" | "revoke" | "monthly" | "disable",
  args: {
    days: number;
    currency: string;
    provider?: Provider;
    account?: string;
  },
  id?: string,
): Promise<{
  error?: string;
  link?: string;
  archive?: Awaited<ReturnType<typeof archives>>;
}> {
  const s = await marketingOwner();
  if (!s || !filters.safeParse(args).success)
    return { error: "Acesso indisponível." };
  const org = s.organizationId,
    db = getSql(),
    { days, currency, provider, account } = args;
  if (
    !checkRateLimit("marketing:report:" + org, { max: 35, windowMs: 60000 })
      .allowed
  )
    return { error: "Aguarde antes de repetir." };
  let link: string | undefined;
  try {
    if (
      operation === "create" &&
      !(await makeReport(org, days, currency, provider, account))
    )
      return { error: "Sem campanhas sincronizadas nesse período e moeda." };
    if (operation === "share" || operation === "revoke") {
      if (!id || !z.uuid().safeParse(id).success)
        return { error: "Relatório inválido." };
      const token = await shareReport(org, id, operation === "share");
      if (token) link = "/api/marketing/relatorio/" + token;
    }
    if (operation === "monthly")
      await db`insert into marketing_schedule(organization_id,currency) values(${org},${currency}) on conflict do nothing`;
    if (operation === "disable")
      await db`delete from marketing_schedule where organization_id=${org} and currency=${currency}`;
    return { archive: await archives(org, currency), link };
  } catch {
    return {
      error: "Não foi possível atualizar os relatórios. Confira o histórico.",
    };
  }
}
