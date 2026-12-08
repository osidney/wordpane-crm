import { createHmac, timingSafeEqual } from "node:crypto";
import { convert } from "html-to-text";
import { z } from "zod";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { audit, caseRow, LegalError } from "./service";

const endpoint = "https://comunicaapi.pje.jus.br/api/v1/comunicacao";
export const djenPageSize = 10;
const number = z.string().regex(/^\d{20}$/);
const region = /^[A-Z]{2}$/;
const date = z.iso.date();
const publication = z.object({
  id: z.number().int().positive(),
  process: number,
  day: date,
  court: z.string().regex(/^[A-Z0-9]{2,12}$/),
  title: z.string().min(1).max(140),
  hash: z.string().regex(/^[\w-]{8,120}$/).nullable(),
  active: z.boolean(),
});

type Publication = z.infer<typeof publication>;

export const djenFilters = z.object({
  process: z.string().trim().max(40).transform(value => value.replace(/[.\-\s]/g, "")).pipe(z.union([number, z.literal("")])),
  oab: z.string().trim().toUpperCase().regex(/^(?:\d{1,8}[A-Z]?)?$/),
  uf: z.string().trim().toUpperCase().regex(/^(?:[A-Z]{2})?$/),
  party: z.string().trim().max(120),
  court: z.string().trim().toUpperCase().regex(/^(?:[A-Z0-9]{2,12})?$/),
  start: date,
  end: date,
  page: z.coerce.number().int().min(1).max(100),
}).refine(value => !!(value.process || value.oab || value.party.length >= 3), "Informe o número CNJ, a OAB ou pelo menos três caracteres do nome da parte.")
  .refine(value => !value.party || value.party.length >= 3, "Informe pelo menos três caracteres do nome da parte.")
  .refine(value => !value.oab || region.test(value.uf), "Informe a UF da OAB.")
  .refine(value => {
    const span = Date.parse(value.end) - Date.parse(value.start);
    return span >= 0 && span <= 30 * 86_400_000;
  }, "Escolha um período de até 31 dias.");

export type DjenFilters = z.infer<typeof djenFilters>;

const rawPublication = z.object({
  id: z.number(),
  numero_processo: z.string(),
  data_disponibilizacao: z.string(),
  siglaTribunal: z.string(),
  tipoComunicacao: z.string().nullish(),
  nomeOrgao: z.string().nullish(),
  texto: z.string().nullish(),
  meio: z.string(),
  ativo: z.boolean(),
  status: z.string().nullish(),
  data_cancelamento: z.string().nullish(),
  hash: z.string().nullish(),
});
const responseSchema = z.object({ status: z.literal("success"), count: z.number().int().nonnegative(), items: z.array(z.unknown()).max(25) });

export function djenCertificate(hash: string | null) {
  return hash ? endpoint + "/" + encodeURIComponent(hash) + "/certidao" : null;
}

export async function searchDjen(filters: DjenFilters, transport: typeof fetch = fetch) {
  const url = new URL(endpoint);
  const query = {
    numeroProcesso: filters.process, numeroOab: filters.oab, ufOab: filters.oab ? filters.uf : "",
    nomeParte: filters.party, siglaTribunal: filters.court, dataDisponibilizacaoInicio: filters.start,
    dataDisponibilizacaoFim: filters.end, pagina: String(filters.page), itensPorPagina: String(djenPageSize), meio: "D",
  };
  for (const [key, value] of Object.entries(query)) if (value) url.searchParams.set(key, value);
  try {
    const response = await transport(url, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000),
      headers: { Accept: "application/json" },
    });
    if (response.status === 429) throw new LegalError("O DJEN atingiu o limite de consultas. Tente novamente em alguns instantes.");
    if (!response.ok || !response.body) throw new Error("unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.length;
      if (bytes > 2_000_000) {
        await reader.cancel();
        throw new Error("large");
      }
      chunks.push(next.value);
    }
    const result = responseSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    const items = result.items.flatMap(value => {
      const raw = rawPublication.safeParse(value);
      if (!raw.success || raw.data.meio !== "D") return [];
      const item = raw.data;
      const parsed = publication.safeParse({
        id: item.id, process: item.numero_processo.replace(/\D/g, ""), day: item.data_disponibilizacao.slice(0, 10),
        court: item.siglaTribunal, title: (item.tipoComunicacao?.trim() || "Publicação").slice(0, 140),
        hash: /^[\w-]{8,120}$/.test(item.hash ?? "") ? item.hash : null,
        active: item.ativo && !item.data_cancelamento && item.status === "P",
      });
      if (!parsed.success || (filters.process && parsed.data.process !== filters.process) ||
          (filters.court && parsed.data.court !== filters.court) ||
          parsed.data.day < filters.start || parsed.data.day > filters.end) return [];
      return [{
        ...parsed.data,
        office: item.nomeOrgao?.slice(0, 200) ?? "",
        excerpt: convert((item.texto ?? "").slice(0, 24000), {
          wordwrap: false, selectors: [{ selector: "a", options: { ignoreHref: true } }],
        }).replace(/\s+/g, " ").trim().slice(0, 650),
        url: djenCertificate(parsed.data.hash),
      }];
    });
    return { items, total: result.count };
  } catch (error) {
    if (error instanceof LegalError) throw error;
    throw new LegalError("Não foi possível consultar o DJEN agora. Tente novamente ou consulte o portal oficial.");
  }
}

function signature(payload: string, actor: SessionContext, caseId: string) {
  return createHmac("sha256", getEnv().BETTER_AUTH_SECRET)
    .update(JSON.stringify(["legal-djen", actor.organizationId, actor.userId, caseId, payload])).digest();
}

export function djenImportToken(item: Publication, actor: SessionContext, caseId: string) {
  const payload = Buffer.from(JSON.stringify({ item: publication.parse(item), expires: Date.now() + 20 * 60_000 })).toString("base64url");
  return payload + "." + signature(payload, actor, caseId).toString("base64url");
}

export async function saveDjenPublication(actor: SessionContext, caseId: string, token: string) {
  const [payload, proof, extra] = token.split(".");
  if (!payload || !proof || extra !== undefined) throw new LegalError("Refaça a consulta para vincular a publicação.");
  const actual = Buffer.from(proof, "base64url");
  const expected = signature(payload, actor, caseId);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new LegalError("Refaça a consulta para vincular a publicação.");
  const { item, expires } = z.object({ item: publication, expires: z.number() })
    .parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  if (expires <= Date.now() || !item.active) throw new LegalError("Refaça a consulta e selecione uma publicação ativa.");
  const org = actor.organizationId;
  const pg = getSql();
  return pg.begin(async tx => {
    if (!await caseRow(tx, actor, caseId, true)) throw new LegalError("Caso indisponível.");
    const [process] = await tx<{ id: string }[]>`
      select id from legal_process where organization_id=${org} and case_id=${caseId} and kind='judicial'
        and number=${item.process} and upper(regexp_replace(court,'[[:space:]-]','','g'))=${item.court} for share`;
    if (!process) throw new LegalError("Vincule ao caso o processo e o tribunal desta publicação antes de registrá-la.");
    const [inserted] = await tx`
      insert into legal_process_movement (organization_id,case_id,process_id,source_key,title,occurred_at,source_url)
      values (${org},${caseId},${process.id},${"djen:" + item.id},${item.title},${item.day + "T12:00:00Z"},${djenCertificate(item.hash)})
      on conflict do nothing returning source_key`;
    if (inserted) await audit(tx, org, caseId, actor.userId, "djen", process.id);
    return Boolean(inserted);
  });
}
