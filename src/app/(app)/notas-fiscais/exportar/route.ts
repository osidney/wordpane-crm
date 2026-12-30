import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { commerceAdmin, fiscalEnabled } from "@/server/commerce-access";
import { environment, type Config } from "@/server/fiscal/provider";
import { labels } from "@/server/fiscal/service";
import { csvTable } from "@/server/prospecting/export-table";

const filters = z.strictObject({
  environment,
  status: z
    .string()
    .refine((s) => !s || s === "pendencias" || Object.hasOwn(labels, s))
    .default(""),
  q: z
    .string()
    .trim()
    .max(100)
    .refine((s) => !s.includes("\0"))
    .default(""),
});

const providers = {
  nacional: "Emissor Nacional",
  asaas: "Asaas",
  notaas: "Notaas",
} satisfies Record<Config["provider"], string>;

type Entry = {
  id: string;
  created: string;
  competence: string | null;
  provider: Config["provider"];
  state: string;
  number: string | null;
  access_key: string | null;
  dps_id: string | null;
  name: string;
  title: string;
  amount: number;
};

const columns = [
  "Ambiente",
  "Criação",
  "Competência",
  "Emissor",
  "Situação",
  "Número da NFS-e",
  "Chave de acesso",
  "Identificador da DPS",
  "Contato no CRM",
  "Serviço",
  "Valor (R$)",
  "Nota no CRM",
];

export async function GET(request: Request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  const session = await getSessionOrNull();
  if (!session || !commerceAdmin(session) || !(await fiscalEnabled(session.organizationId)))
    return new Response(null, { status: 404, headers });

  const params = new URL(request.url).searchParams;
  const input = filters.safeParse(Object.fromEntries(params));
  if (!input.success || new Set(params.keys()).size !== params.size)
    return new Response("Confira o ambiente e os filtros da exportação.", { status: 400, headers });

  const { environment: env, q, status } = input.data;
  const production = env === "production";
  if (production && process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    return new Response(null, { status: 404, headers });
  const base = new URL(getEnv().APP_BASE_URL).origin;
  // Same filters as InvoiceHistory, across all pages. Do not export issuer
  // responses, contact documents, signed links or the encrypted payload.
  const rows = getSql()<Entry[]>`
    select f.id, f.provider, f.state, f.number, f.amount, f.title, c.name,
      to_char(f.created_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') as created,
      to_char(f.competence, 'DD/MM/YYYY') as competence,
      case when f.provider='nacional' and f.remote_id ~ '^[0-9]{50}$' then f.remote_id end as access_key,
      f.dps_id
    from fiscal_invoice f
    join contact c on c.organization_id=f.organization_id and c.id=f.contact_id
    where f.organization_id=${session.organizationId} and f.environment=${env}
      and (${status}='' or f.state=${status}
        or (${status}='pendencias' and f.state in ('error','unknown')))
      and (${q}='' or concat_ws(' ',c.name,f.title,f.number,f.payment_ref,f.id,f.remote_id,f.dps_id) ilike ${"%" + q + "%"})
    order by f.created_at desc, f.id`;
  const batches = rows.cursor(500)[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(csvTable([columns])));
    },
    async pull(controller) {
      const next = await batches.next();
      // A cancellation while the first cursor fetch was in flight can
      // precede creation of the database handle that return() must close.
      if (cancelled) {
        await batches.return?.();
        return;
      }
      if (next.done) return controller.close();
      const entries = next.value.map((row) => [
        production ? "Produção" : "Homologação",
        row.created,
        row.competence ?? "",
        providers[row.provider],
        Object.hasOwn(labels, row.state) ? labels[row.state]! : "Em análise",
        row.number ?? "",
        row.access_key ?? "",
        row.dps_id ?? "",
        row.name,
        row.title,
        (row.amount / 100).toFixed(2).replace(".", ","),
        base + "/notas-fiscais?environment=" + env + "&nota=" + encodeURIComponent(row.id),
      ]);
      // Keep one UTF-8 BOM at file start, never between batches.
      controller.enqueue(encoder.encode(csvTable(entries).slice(1)));
    },
    async cancel() {
      cancelled = true;
      await batches.return?.();
    },
  });
  return new Response(body, {
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="notas-fiscais-' +
        (production ? "producao" : "homologacao") +
        '.csv"',
    },
  });
}
