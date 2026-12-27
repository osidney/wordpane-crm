import { funnelDirectory } from "@/server/funnels/settings";
import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { sumable } from "@/lib/money";
import {
  bucketsDelPeriodo,
  comparable,
  rate,
  type FunnelStepDto,
  type LossReasonRowDto,
  type SalesBlockDto,
  type SalesOverview,
  type SalesTrendPoint,
  type StageKind,
  type StageTimingDto,
} from "@/lib/analytics";
import { LOSS_REASON_LABEL, type LossReason } from "@/lib/types";
import type { ResolvedPeriod } from "@/server/analytics/period";
import { SOURCE_LABELS, isSourceValue } from "@/server/contact-source";
import { effectiveSourceExpr, localDateExpr, notLabContact } from "@/server/analytics/shared";

/**
 * 019 — Bloque de ventas y embudo.
 *
 * Casi todo se agrega en SQL: traer los leads a Node para sumarlos aguanta 200
 * y se cae con 20 000, justo cuando el negocio crezca y la pantalla importe
 * más. La excepción es el desenlace de cada lead, que la base resuelve con un
 * DISTINCT ON y aquí solo se reparte en cubetas.
 *
 * Portado de la edición en la nube sin el «dinero esperado»: necesita la probabilidad
 * de cierre del lead, una columna que el raíz no tiene (spec 019, D5).
 */
export async function resultFunnels(org:string){
 return funnelDirectory(org);
}
function stageScope(org:string,ids:string[]){
 return ids.length?inArray(schema.lead.stageId,getDb().select({id:schema.pipelineStage.id}).from(schema.pipelineStage).where(scoped(schema.pipelineStage.organizationId,org,inArray(schema.pipelineStage.funnelId,ids)))):undefined;
}
export async function salesBlock(
  organizationId: string,
  period: ResolvedPeriod,
  businessCurrency: string, funnelIds:string[]=[],
  overview?: { attribution: boolean },
): Promise<SalesBlockDto> {
  const { start, end, previousStart, previousEnd } = period;

  // El desenlace de cada lead se resuelve UNA vez y de ahí salen los
  // indicadores, la serie y los motivos de pérdida. Si cada bloque lo dedujera
  // por su cuenta podrían contradecirse entre sí en la misma pantalla.
  const [desenlaces, desenlacesPrev] = await Promise.all([
    desenlacesDelPeriodo(organizationId, start, end, funnelIds, overview?.attribution),
    desenlacesDelPeriodo(organizationId, previousStart, previousEnd, funnelIds),
  ]);
  const cerrados = clasificarCierres(desenlaces, businessCurrency);
  const cerradosPrev = clasificarCierres(desenlacesPrev, businessCurrency);

  const [nuevos, nuevosPrev, timeToWinDays, serie, embudo, tiempos, completeFrom, vivo] =
    await Promise.all([
      contarNuevos(organizationId, start, end,funnelIds),
      contarNuevos(organizationId, previousStart, previousEnd,funnelIds),
      diasHastaGanar(organizationId, cerrados.won),
      serieTemporal(organizationId, period, cerrados.won, businessCurrency,funnelIds),
      embudoCohorte(organizationId, start, end,funnelIds),
      tiemposPorEtapa(organizationId, start, end,funnelIds),
      primerEventoReal(organizationId,funnelIds),
      pipelineVivo(organizationId, businessCurrency,funnelIds),
    ]);

  const wonCount = cerrados.won.length;
  const lostCount = cerrados.lost.length;

  // Ticket promedio sobre los tratos que SÍ tienen monto en la moneda del
  // negocio: dividir entre todos los ganados castigaría el promedio con los
  // que nadie capturó.
  const avgTicketCents =
    cerrados.wonWithAmount > 0
      ? Math.round(cerrados.wonCents / cerrados.wonWithAmount)
      : null;

  return {
    period: period.dto,
    ...(overview && { overview: salesOverview(desenlaces, desenlacesPrev, period.dto, businessCurrency, overview.attribution) }),
    kpis: {
      newLeads: comparable(nuevos, nuevosPrev),
      won: comparable(wonCount, cerradosPrev.won.length),
      lost: comparable(lostCount, cerradosPrev.lost.length),
      wonCents: comparable(cerrados.wonCents, cerradosPrev.wonCents),
      winRate: rate(wonCount, wonCount + lostCount),
      avgTicketCents,
    },
    pipeline: vivo,
    series: serie,
    funnel: embudo[0]?.steps??[],
    funnels:embudo,
    timing: tiempos,
    timeToWinDays,
    completeFrom,
    lossReasons: motivosDePerdida(desenlaces),
    // "Vacío" habla del PERIODO, no del tablero: el embudo de hoy casi siempre
    // tiene algo, y si contara un rango de 2020 nunca podría declararse vacío.
    empty: nuevos === 0 && wonCount === 0 && lostCount === 0,
  };
}

/** Prospectos que entraron: leads creados en el rango, sin los del Laboratorio. */
async function contarNuevos(
  organizationId: string,
  start: Date,
  end: Date, funnelIds:string[]
): Promise<number> {
  const rows = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.lead)
    .where(
      scoped(
        schema.lead.organizationId,
        organizationId,
        gte(schema.lead.createdAt, start),
        lt(schema.lead.createdAt, end),
        stageScope(organizationId,funnelIds),
        notLabContact(schema.lead.contactId)
      )
    );
  return rows[0]?.n ?? 0;
}

type Cierres = {
  won: string[];
  lost: string[];
  wonCents: number;
  wonWithAmount: number;
};

export type Desenlace = {
  leadId: string;
  kind: StageKind;
  lossReason: LossReason | null;
  amountCents: number | null;
  currency: string | null;
};

type Closing = Desenlace & {
  occurredAt: Date;
  source?: string | null;
  operatorId?: string | null;
  operator?: string | null;
};

/** The same final movement per lead feeds the KPIs, graph and breakdowns.
 * Bucket labels and dates are always interpreted in the company's timezone. */
export function salesOverview(
  current: Closing[],
  previous: Closing[],
  period: SalesBlockDto["period"],
  currency: string,
  attribution: boolean,
): SalesOverview {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: period.timezone, year: "numeric", month: "2-digit", day: "2-digit",
  });
  function curve(rows: Closing[], from: string, to: string): SalesTrendPoint[] {
    const byDate = new Map<string, Closing[]>();
    for (const row of rows) {
      if (row.kind === "open") continue;
      const bucket = formatter.format(row.occurredAt).slice(0, period.granularity === "month" ? 7 : 10);
      if (!byDate.has(bucket)) byDate.set(bucket, []);
      byDate.get(bucket)!.push(row);
    }
    let won = 0, cents = 0, withAmount = 0, closed = 0;
    return bucketsDelPeriodo({ from, to, granularity: period.granularity }).map(bucket => {
      for (const row of byDate.get(bucket) ?? []) {
        closed++;
        if (row.kind !== "won") continue;
        won++;
        if (sumable(row, currency)) {
          cents += row.amountCents!;
          withAmount++;
        }
      }
      return { bucket, won, cents, average: withAmount ? Math.round(cents / withAmount) : null, winRate: rate(won, closed) };
    });
  }
  const summary: SalesOverview = {
    current: curve(current, period.from, period.to),
    previous: curve(previous, period.previousFrom, period.previousTo),
  };
  if (!attribution) return summary;

  const sources = new Map<string, number>();
  const operators = new Map<string | null, { name: string | null; won: number; cents: number }>();
  for (const row of current) {
    if (row.kind !== "won") continue;
    const source = isSourceValue(row.source) ? row.source : "desconocida";
    const label = SOURCE_LABELS[source];
    sources.set(label, (sources.get(label) ?? 0) + 1);
    const key = row.operator ? row.operatorId ?? null : null;
    const group = operators.get(key) ?? { name: row.operator ?? null, won: 0, cents: 0 };
    group.won++;
    if (sumable(row, currency)) group.cents += row.amountCents!;
    operators.set(key, group);
  }
  summary.sources = Array.from(sources, ([label, won]) => ({ label, won })).sort((a, b) => b.won - a.won);
  summary.operators = Array.from(operators.values()).sort((a, b) => b.cents - a.cents || b.won - a.won);
  return summary;
}

/**
 * Cómo terminó cada lead que se movió dentro del rango: su ÚLTIMO movimiento,
 * sea del tipo que sea.
 *
 * Mirar solo los eventos de cierre no alcanza. Sacar una tarjeta de Ganado y
 * devolverla al embudo deja un evento `open`, así que el último evento *de
 * cierre* seguiría diciendo "ganado" y el trato aparecería como venta —encima
 * del mismo dinero contado otra vez en "hoy en el embudo"—. Y un trato que se
 * gana, se saca y se vuelve a ganar deja dos eventos `won` del mismo lead, que
 * sumarían el monto dos veces. Con el desenlace único los dos casos
 * desaparecen.
 */
export async function desenlacesDelPeriodo(
  organizationId: string,
  start: Date,
  end: Date, funnelIds:string[],
  attribution = false,
): Promise<Closing[]> {
  const event = schema.leadStageEvent;
  const contact = schema.contact;
  // Do not join people or resolve sources for the intelligence brief, the
  // earlier period, or a report without access to attribution.
  return getDb()
    .selectDistinctOn([schema.leadStageEvent.leadId], {
      ...(attribution && {
        source: sql<string | null>`case when ${event.toStageKind} = 'won' then (
          select ${effectiveSourceExpr(contact.organizationId, contact.id, contact.source)}
          from ${contact}
          where ${contact.organizationId} = ${event.organizationId} and ${contact.id} = ${event.contactId}
        ) end`,
        operatorId: event.actorUserId,
        operator: sql<string | null>`case when ${event.toStageKind} = 'won' then (
          select u.name from member m inner join "user" u on u.id = m.user_id
          where m.organization_id = ${event.organizationId} and m.user_id = ${event.actorUserId} limit 1
        ) end`,
      }),
      occurredAt: event.occurredAt,
      leadId: event.leadId,
      kind: schema.leadStageEvent.toStageKind,
      lossReason: schema.leadStageEvent.lossReason,
      amountCents: schema.lead.amountCents,
      currency: schema.lead.currency,
    })
    .from(schema.leadStageEvent)
    .innerJoin(schema.lead, and(eq(schema.lead.id, event.leadId), eq(schema.lead.organizationId, event.organizationId)))
    .where(
      scoped(
        schema.leadStageEvent.organizationId,
        organizationId,
        gte(schema.leadStageEvent.occurredAt, start),
        lt(schema.leadStageEvent.occurredAt, end),
        stageScope(organizationId,funnelIds),
        notLabContact(schema.leadStageEvent.contactId)
      )
    )
    .orderBy(
      schema.leadStageEvent.leadId,
      desc(schema.leadStageEvent.occurredAt),
      desc(schema.leadStageEvent.createdAt)
    );
}

/**
 * Tratos cerrados en el rango. Se cuenta el LEAD, no el evento.
 *
 * El dinero sale del monto ACTUAL del lead —no se guarda histórico del monto—,
 * y solo suma el que está en la moneda del negocio.
 */
export function clasificarCierres(
  desenlaces: Desenlace[],
  businessCurrency: string
): Cierres {
  const won: string[] = [];
  const lost: string[] = [];
  let wonCents = 0;
  let wonWithAmount = 0;

  for (const d of desenlaces) {
    // `open` = el lead volvió al embudo y no cerró nada en este rango.
    if (d.kind === "won") {
      won.push(d.leadId);
      if (sumable({ amountCents: d.amountCents, currency: d.currency }, businessCurrency)) {
        wonCents += d.amountCents!;
        wonWithAmount += 1;
      }
    } else if (d.kind === "lost") {
      lost.push(d.leadId);
    }
  }

  return { won, lost, wonCents, wonWithAmount };
}

/**
 * Días desde que entró el prospecto hasta que se ganó. Solo con eventos
 * REALES: los sembrados por la migración traen `updated_at` como fecha, que
 * cualquier edición posterior pisó, y contaminarían el promedio.
 */
async function diasHastaGanar(
  organizationId: string,
  leadIds: string[]
): Promise<number | null> {
  if (leadIds.length === 0) return null;
  const rows = await getDb()
    .select({
      dias: sql<number | null>`avg(extract(epoch from (${schema.leadStageEvent.occurredAt} - ${schema.lead.createdAt})) / 86400)::float`,
    })
    .from(schema.leadStageEvent)
    .innerJoin(schema.lead, eq(schema.lead.id, schema.leadStageEvent.leadId))
    .where(
      scoped(
        schema.leadStageEvent.organizationId,
        organizationId,
        inArray(schema.leadStageEvent.leadId, leadIds),
        eq(schema.leadStageEvent.toStageKind, "won"),
        eq(schema.leadStageEvent.approximate, false)
      )
    );
  const dias = rows[0]?.dias;
  return dias === null || dias === undefined ? null : Math.round(dias * 10) / 10;
}

/**
 * Serie por día o por mes, cortada en la zona del negocio.
 *
 * `wonLeadIds` son los tratos que el periodo ya dio por ganados; la serie NO
 * vuelve a decidir quién ganó, solo reparte esos mismos en el calendario. Es lo
 * que mantiene la gráfica cuadrada con el indicador de arriba.
 */
async function serieTemporal(
  organizationId: string,
  period: ResolvedPeriod,
  wonLeadIds: string[],
  businessCurrency: string, funnelIds:string[]
): Promise<SalesBlockDto["series"]> {
  const db = getDb();
  const { start, end, timezone } = period;
  const porMes = period.dto.granularity === "month";

  const [nuevos, ganados] = await Promise.all([
    db
      .select({
        bucket: localDateExpr(schema.lead.createdAt, timezone, porMes),
        n: sql<number>`count(*)::int`,
      })
      .from(schema.lead)
      .where(
        scoped(
          schema.lead.organizationId,
          organizationId,
          gte(schema.lead.createdAt, start),
          lt(schema.lead.createdAt, end),
          stageScope(organizationId,funnelIds),
        notLabContact(schema.lead.contactId)
        )
      )
      // GROUP BY 1 (posición), no la expresión repetida: `localDateExpr` lleva
      // parámetros y Postgres vería dos expresiones distintas.
      .groupBy(sql`1`),
    // Se agrupa por (día, lead) y NO por día a secas: el dinero es del LEAD, y
    // sumarlo por evento haría que un trato ganado dos veces valiera el doble.
    // El colapso a un solo bucket por lead se hace abajo, en memoria, porque
    // los cierres de un rango son pocos por naturaleza.
    wonLeadIds.length === 0
      ? []
      : db
          .select({
            bucket: localDateExpr(schema.leadStageEvent.occurredAt, timezone, porMes),
            leadId: schema.leadStageEvent.leadId,
            lastAt: sql<number>`extract(epoch from max(${schema.leadStageEvent.occurredAt}))::float`,
            cents: sql<number>`coalesce(max(case when ${schema.lead.amountCents} is not null and coalesce(${schema.lead.currency}, ${businessCurrency}) = ${businessCurrency} then ${schema.lead.amountCents} else 0 end), 0)::int`,
          })
          .from(schema.leadStageEvent)
          .innerJoin(schema.lead, eq(schema.lead.id, schema.leadStageEvent.leadId))
          .where(
            scoped(
              schema.leadStageEvent.organizationId,
              organizationId,
              gte(schema.leadStageEvent.occurredAt, start),
              lt(schema.leadStageEvent.occurredAt, end),
              eq(schema.leadStageEvent.toStageKind, "won"),
              inArray(schema.leadStageEvent.leadId, wonLeadIds)
            )
          )
          .groupBy(sql`1`, schema.leadStageEvent.leadId),
  ]);

  const buckets = new Map<string, SalesBlockDto["series"][number]>();
  for (const r of nuevos) {
    buckets.set(r.bucket, { bucket: r.bucket, newLeads: r.n, won: 0, wonCents: 0 });
  }
  // Un lead ganado en dos días distintos del rango sigue siendo UN trato: se
  // queda en el bucket de su último cierre, que es lo que el indicador cuenta.
  const ultimoBucket = new Map<string, { bucket: string; cents: number; at: number }>();
  for (const r of ganados) {
    const at = Number(r.lastAt);
    const previo = ultimoBucket.get(r.leadId);
    if (previo && previo.at >= at) continue;
    ultimoBucket.set(r.leadId, { bucket: r.bucket, cents: r.cents, at });
  }
  for (const g of ultimoBucket.values()) {
    const prev = buckets.get(g.bucket) ?? {
      bucket: g.bucket,
      newLeads: 0,
      won: 0,
      wonCents: 0,
    };
    prev.won += 1;
    prev.wonCents += g.cents;
    buckets.set(g.bucket, prev);
  }
  // Cada cubeta del periodo, con cero donde no pasó nada.
  return bucketsDelPeriodo(period.dto).map(
    (bucket) => buckets.get(bucket) ?? { bucket, newLeads: 0, won: 0, wonCents: 0 }
  );
}

/**
 * Embudo de COHORTE: de los prospectos que ENTRARON en el rango, cuántos
 * llegaron a cada etapa (en cualquier momento, incluso después del rango).
 *
 * Es la pregunta del dueño —"de cada 100 que entran, cuántos cierran"— y no la
 * mezcla de cohortes que daría contar eventos sueltos.
 */
async function embudoCohorte(
  organizationId: string,
  start: Date,
  end: Date, funnelIds:string[]
): Promise<{id:string;name:string;steps:FunnelStepDto[]}[]> {
  const db = getDb();

  const [etapas, alcanzadas, funnels] = await Promise.all([
    db
      .select()
      .from(schema.pipelineStage)
      .where(scoped(schema.pipelineStage.organizationId, organizationId, funnelIds.length?inArray(schema.pipelineStage.funnelId,funnelIds):undefined))
      .orderBy(asc(schema.pipelineStage.position)),
    db
      .select({
        leadId: schema.leadStageEvent.leadId,
        funnelId:schema.pipelineStage.funnelId,
        maxOpenPos: sql<
          number | null
        >`max(case when ${schema.pipelineStage.kind} = 'open' then ${schema.pipelineStage.position} end)`,
        won: sql<number>`max(case when ${schema.leadStageEvent.toStageKind} = 'won' then 1 else 0 end)::int`,
      })
      .from(schema.leadStageEvent)
      .innerJoin(schema.lead, eq(schema.lead.id, schema.leadStageEvent.leadId))
      .innerJoin(
        schema.pipelineStage,
        eq(schema.pipelineStage.id, schema.leadStageEvent.toStageId)
      )
      .where(
        scoped(
          schema.leadStageEvent.organizationId,
          organizationId,
          gte(schema.lead.createdAt, start),
          lt(schema.lead.createdAt, end),
          stageScope(organizationId,funnelIds),
          sql`${schema.pipelineStage.funnelId}=(select st.funnel_id from pipeline_stage st where st.id=${schema.lead.stageId} and st.organization_id=${organizationId})`,
          notLabContact(schema.leadStageEvent.contactId)
        )
      )
      .groupBy(schema.leadStageEvent.leadId,schema.pipelineStage.funnelId),
     resultFunnels(organizationId),
  ]);

  return funnels.filter(f=>!funnelIds.length||funnelIds.includes(f.id)).map(f=>({...f,steps:armarEmbudo(etapas.filter(s=>s.funnelId===f.id),alcanzadas.filter(r=>r.funnelId===f.id))}));
}

/**
 * El embudo a partir de las etapas y de hasta dónde llegó cada lead. Aparte y
 * puro para poder probar sus reglas sin base.
 *
 * Un lead cuenta UNA vez por etapa aunque haya ido y vuelto, y el acumulado
 * solo corre sobre etapas ABIERTAS: si "Perdido" tuviera una posición alta, un
 * trato perdido aparecería como si hubiera pasado por todas.
 */
export function armarEmbudo(
  etapas: { id: string; name: string; kind: StageKind; position: number }[],
  alcanzadas: { maxOpenPos: number | null; won: number }[]
): FunnelStepDto[] {
  const abiertas = etapas.filter((s) => s.kind === "open");
  const ganada = etapas.find((s) => s.kind === "won");

  const pasos: FunnelStepDto[] = abiertas.map((s) => ({
    stageId: s.id,
    name: s.name,
    kind: s.kind,
    reached: alcanzadas.filter(
      (a) => a.maxOpenPos !== null && Number(a.maxOpenPos) >= s.position
    ).length,
    advanceRate: null,
  }));

  pasos.push({
    stageId: ganada?.id ?? null,
    name: ganada?.name ?? "Ganho",
    kind: "won",
    reached: alcanzadas.filter((a) => a.won === 1).length,
    advanceRate: null,
  });

  for (let i = 0; i < pasos.length - 1; i++) {
    pasos[i]!.advanceRate = rate(pasos[i + 1]!.reached, pasos[i]!.reached);
  }
  return pasos;
}

/**
 * Días que un lead pasa en cada etapa: diferencia entre un evento y el
 * siguiente del mismo lead, los dos dentro del rango y los dos REALES. Un tramo
 * medido contra una fecha sembrada por la migración no mide nada.
 */
async function tiemposPorEtapa(
  organizationId: string,
  start: Date,
  end: Date, funnelIds:string[]
): Promise<StageTimingDto[]> {
  const rows = await getDb()
    .select({
      stageId: schema.leadStageEvent.toStageId,
      name: schema.leadStageEvent.toStageName,
      funnelId:schema.pipelineStage.funnelId,
      funnelName:sql<string|null>`(select f.name from sales_funnel f where f.organization_id=${organizationId} and f.id=${schema.pipelineStage.funnelId})`,
      dias: sql<
        number | null
      >`extract(epoch from (lead(${schema.leadStageEvent.occurredAt}) over (partition by ${schema.leadStageEvent.leadId} order by ${schema.leadStageEvent.occurredAt}) - ${schema.leadStageEvent.occurredAt})) / 86400`,
    })
    .from(schema.leadStageEvent).leftJoin(schema.pipelineStage,eq(schema.pipelineStage.id,schema.leadStageEvent.toStageId)).innerJoin(schema.lead,eq(schema.lead.id,schema.leadStageEvent.leadId))
    .where(
      scoped(
        schema.leadStageEvent.organizationId,
        organizationId,
        eq(schema.leadStageEvent.approximate, false),
        gte(schema.leadStageEvent.occurredAt, start),
        lt(schema.leadStageEvent.occurredAt, end),
        stageScope(organizationId,funnelIds),
        notLabContact(schema.leadStageEvent.contactId)
      )
    );

  const porEtapa = new Map<string, { stageId: string | null; name: string; dias: number[] }>();
  for (const r of rows) {
    if (r.dias === null || (funnelIds.length && (!r.funnelId || !funnelIds.includes(r.funnelId)))) continue;
    const key = r.stageId ?? r.name;
    const bucket = porEtapa.get(key) ?? { stageId: r.stageId, name: r.funnelName && funnelIds.length!==1 ? r.funnelName+" · "+r.name : r.name, dias: [] };
    bucket.dias.push(Number(r.dias));
    porEtapa.set(key, bucket);
  }

  return [...porEtapa.values()]
    .map((b) => ({
      stageId: b.stageId,
      name: b.name,
      avgDays: Math.round((b.dias.reduce((a, d) => a + d, 0) / b.dias.length) * 10) / 10,
      sample: b.dias.length,
    }))
    .sort((a, b) => (b.avgDays ?? 0) - (a.avgDays ?? 0));
}

/**
 * Desde cuándo los tiempos son completos: el primer evento observado de
 * verdad. Solo importa si hay eventos SEMBRADOS (la bitácora se instaló sobre
 * leads que ya existían); sin ellos el historial es completo desde el inicio y
 * no hay nada que advertir.
 */
async function primerEventoReal(organizationId: string, funnelIds:string[]
): Promise<string | null> {
  const rows = await getDb()
    .select({
      at: sql<Date | null>`min(${schema.leadStageEvent.occurredAt}) filter (where ${schema.leadStageEvent.approximate} = false)`.mapWith(
        schema.leadStageEvent.occurredAt
      ),
      sembrados: sql<number>`count(*) filter (where ${schema.leadStageEvent.approximate} = true)::int`,
    })
    .from(schema.leadStageEvent)
    .innerJoin(schema.lead,eq(schema.lead.id,schema.leadStageEvent.leadId)).where(scoped(schema.leadStageEvent.organizationId, organizationId,stageScope(organizationId,funnelIds)));
  if (!rows[0]?.sembrados) return null;
  return rows[0].at?.toISOString() ?? null;
}

/**
 * Motivos de pérdida del periodo. Sale del MISMO desenlace que los
 * indicadores: la tabla no puede contar un trato que arriba no es perdido.
 */
export function motivosDePerdida(desenlaces: Desenlace[]): LossReasonRowDto[] {
  const acc = new Map<LossReason | "sin_registro", LossReasonRowDto>();

  for (const d of desenlaces) {
    if (d.kind !== "lost") continue;
    const reason = d.lossReason ?? "sin_registro";
    const row = acc.get(reason) ?? {
      reason,
      label: d.lossReason ? LOSS_REASON_LABEL[d.lossReason] : "Motivo não informado",
      count: 0,
    };
    row.count += 1;
    acc.set(reason, row);
  }

  return [...acc.values()].sort((a, b) => b.count - a.count);
}

/**
 * El embudo de HOY: dinero de las etapas abiertas en la moneda del negocio,
 * cuántos no tienen monto y cuántos están en otra moneda. Una sola pasada en
 * SQL; la suma va como `bigint` porque muchos montos de `integer` se salen de
 * `integer`.
 */
async function pipelineVivo(
  organizationId: string,
  businessCurrency: string, funnelIds:string[]
): Promise<SalesBlockDto["pipeline"]> {
  const mismaMoneda = sql`coalesce(${schema.lead.currency}, ${businessCurrency}) = ${businessCurrency}`;
  const rows = await getDb()
    .select({
      openCents: sql<string>`coalesce(sum(${schema.lead.amountCents}) filter (where ${schema.lead.amountCents} is not null and ${mismaMoneda}), 0)::bigint`,
      withoutAmount: sql<number>`count(*) filter (where ${schema.lead.amountCents} is null)::int`,
      otherCurrency: sql<number>`count(*) filter (where ${schema.lead.amountCents} is not null and not (${mismaMoneda}))::int`,
    })
    .from(schema.lead)
    .innerJoin(schema.pipelineStage, eq(schema.pipelineStage.id, schema.lead.stageId))
    .where(
      scoped(
        schema.lead.organizationId,
        organizationId,
        isNull(schema.lead.removedFromFunnelAt),
        eq(schema.pipelineStage.kind, "open"),
        stageScope(organizationId,funnelIds),
        notLabContact(schema.lead.contactId)
      )
    );

  const r = rows[0];
  return {
    openCents: Number(r?.openCents ?? 0),
    withoutAmount: r?.withoutAmount ?? 0,
    otherCurrency: r?.otherCurrency ?? 0,
  };
}
