import { getSql } from "@/lib/db";
import type { ProposalIssuer } from "@/lib/proposal-issuer";
export async function readIssuer(org: string, sql: import("postgres").ISql = getSql()) {
  const [row] = await sql<ProposalIssuer[]>`select company_name as "companyName",cnpj,address,email,phone from proposal_issuer where organization_id=${org}`;
  return row ?? null;
}
export async function saveIssuer(org: string, issuer: ProposalIssuer) {
  const sql = getSql();
  const values = {company_name: issuer.companyName, cnpj: issuer.cnpj, address: issuer.address, email: issuer.email, phone: issuer.phone};
  await sql`insert into proposal_issuer ${sql({organization_id: org, ...values})}
    on conflict (organization_id) do update set ${sql(values)}`;
}
