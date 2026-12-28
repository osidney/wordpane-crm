import type { SharedService } from "@/server/customer-portal/services";
import {
  scheduleAppointments,
  hasScheduleHistory,
} from "@/server/vertical-scheduling/service";
import { enabledVerticals } from "@/server/verticals/access";
import { aestheticsPortalView } from "@/server/aesthetics/service";
import { petshopPortalView } from "@/server/petshop/service";
import { getSql } from "@/lib/db";
import { todayInBrazil } from "@/server/asaas/types";
import { studentData } from "@/server/academy/service";
import type { listBills } from "@/server/commerce/billing";
import type { portalCommerce } from "@/server/commerce/service";
import {
  portalPermissions,
  type PortalMember,
} from "@/server/customer-portal/access";
import {
  portalFinance,
  portalProposals,
} from "@/server/customer-portal/records";
import { portalRequests } from "@/server/customer-portal/requests";
import { sharedProgress } from "@/server/task-flows/store";
import type { StudentData } from "@/lib/academy";

export const brl = (amount: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    amount / 100,
  );
export const when = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });
const day = (v: string) => v.split("-").reverse().join("/");
const iso = (v: Date | string) => new Date(v).toISOString();
type Kind =
  | "atendimento"
  | "contrato"
  | "proposta"
  | "fatura"
  | "reuniao"
  | "curso"
  | "solicitacao"
  | "publicacao"
  | "servico";
export type SummaryRow = {
  kind: Kind;
  reviewService?: string;
  title: string;
  detail: string;
  action: string;
  href: string;
  date: string;
};
export function resumeCourse(data: StudentData) {
  const progress = new Map<string, StudentData["progress"]>();
  for (const p of data.progress) {
    if (!progress.has(p.courseId)) progress.set(p.courseId, []);
    progress.get(p.courseId)!.push(p);
  }
  const courses = data.courses
    .filter((c) => c.accessible && c.lessonCount)
    .map((c) => {
      const rows = progress.get(c.id) ?? [];
      const done = new Set(rows.filter((p) => p.done).map((p) => p.lessonId));
      const exam = data.exams?.[c.id];
      const completed =
        c.lessons.every((l) => done.has(l.id)) &&
        (!exam || exam.scores.some((s) => s >= exam.minimum));
      const current = rows.find(
        (p) =>
          !p.done &&
          p.seconds > 0 &&
          c.lessons.some((l) => l.id === p.lessonId),
      );
      const next =
        current?.lessonId ??
        c.lessons.find((l) => !done.has(l.id))?.id ??
        c.lessons[0]?.id;
      return {
        course: c,
        next,
        completed,
        last: rows.length
          ? Math.max(...rows.map((p) => Date.parse(p.updatedAt)))
          : 0,
        done: c.lessons.filter((l) => done.has(l.id)).length,
      };
    });
  const next = courses
    .filter((c) => !c.completed)
    .sort((a, b) => b.last - a.last)[0];
  if (!next) return null;
  const { course: c } = next;
  const track = c.path ? data.courses.filter((o) => o.path === c.path) : [];
  const done = c.path
    ? courses.filter((o) => o.completed && o.course.path === c.path).length
    : next.done;
  const total = c.path
    ? track.length
    : c.lessonCount + Number(!!data.exams?.[c.id]);
  return {
    name: c.path || c.title,
    path: c.path,
    course: c.title,
    total,
    done,
    percent: Math.floor((100 * done) / total),
    href:
      "/portal?guia=cursos&curso=" +
      c.id +
      (next.next ? "&aula=" + next.next : ""),
    action:
      next.done === c.lessonCount
        ? "Fazer prova"
        : next.last
          ? "Continuar aula"
          : "Iniciar curso",
  };
}
async function verticalData({ org, contactId }: PortalMember) {
  const modules = await enabledVerticals(org);
  const [pets, aesthetics, clinic] = await Promise.all([
    modules.includes("petshop") ? petshopPortalView(org, contactId) : null,
    modules.includes("aesthetics")
      ? aestheticsPortalView(org, contactId)
      : null,
    modules.includes("clinic")
      ? hasScheduleHistory(org, "clinic", contactId)
      : false,
  ]);
  return { pets, aesthetics, clinic, barber: modules.includes("barber") };
}
type VerticalData = Awaited<ReturnType<typeof verticalData>>;
async function appointments(member: PortalMember, preloaded?: VerticalData) {
  const ctx = preloaded ?? (await verticalData(member));
  const rows: SummaryRow[] = [];
  const now = Date.now();
  function add(start: string | Date, title: string, tab: string) {
    const date = iso(start);
    if (Date.parse(date) > now)
      rows.push({
        kind: "atendimento",
        date,
        title,
        detail: when(date) + " · Brasília",
        action: "Consultar",
        href: "/portal?guia=" + tab,
      });
  }
  if (ctx.pets?.pets.length)
    for (const b of ctx.pets.bookings) {
      if (b.status === "booked")
        add(b.starts, b.pet + " · " + b.service, "petshop");
    }
  for (const a of ctx.aesthetics?.appointments ?? []) {
    if (a.status === "agendada") add(a.startsAt, a.procedure, "aesthetics");
  }
  await Promise.all(
    (["clinic", "barber"] as const).map(async (key) => {
      if (!ctx[key]) return;
      const visits = await scheduleAppointments(member.org, key, {
        contact: member.contactId,
        from: new Date(now).toISOString(),
      });
      for (const v of visits)
        if (v.status === "booked" || v.status === "confirmed")
          add(v.starts, v.service, key);
    }),
  );
  return rows;
}
export async function portalSummary(
  member: PortalMember,
  sales: Awaited<ReturnType<typeof portalCommerce>> | null,
  bills: Awaited<ReturnType<typeof listBills>>,
  cursos: boolean,
  publicacoes: boolean,
  verticals?: VerticalData,
  services: SharedService[] = [],
) {
  const { org, contactId } = member,
    access = portalPermissions(member.role);
  const [
    requests,
    finance,
    proposals,
    meetings,
    checklists,
    school,
    posts,
    visits,
  ] = await Promise.all([
    access.support ? portalRequests(org, contactId) : [],
    access.finance ? portalFinance(member, false) : null,
    access.finance ? portalProposals(member) : [],
    access.support
      ? getSql()<
          { date: Date }[]
        >`select scheduled_at at time zone 'UTC' as date from booking b
where organization_id=${org} and contact_id=${contactId} and not is_test and kind='session' and status='agendada' and scheduled_at>now() at time zone 'UTC'
and not exists(select 1 from aesthetics_appointment a where a.organization_id=b.organization_id and a.booking_id=b.id)
order by scheduled_at limit 100`
      : [],
    access.support ? sharedProgress(org, contactId) : [],
    cursos ? studentData(member) : null,
    publicacoes && access.manage
      ? getSql()<
          { count: number }[]
        >`select count(*)::int as count from marketing_social_post where organization_id=${org} and client_contact_id=${contactId} and simulation=${process.env.WORDPANE_LOCAL_SIMULATOR === "1"} and state='client_review'`
      : [],
    access.support ? appointments(member, verticals) : [],
  ]);
  const pending: SummaryRow[] = [],
    history: SummaryRow[] = [],
    upcoming: SummaryRow[] = visits;
  const today = todayInBrazil();
  const entries = access.finance
    ? [
        ...(finance?.entries ?? []),
        ...bills.map((b) => ({ ...b, status: b.providerStatus })),
      ]
    : [];
  const serviceNames = new Map(services.map(service => [service.id, service.name]));
  let amount = 0;
  for (const b of entries)
    if (["OVERDUE", "PENDING"].includes(b.status)) {
      amount += b.amount;
      const item: SummaryRow = {
        kind: "fatura",
        title: ("serviceId" in b && b.serviceId && serviceNames.get(b.serviceId)) || b.title,
        detail:
          brl(b.amount) +
          " · " +
          (b.date < today ? "Venceu em " : "Vence em ") +
          day(b.date),
        href: "/portal?guia=financeiro",
        action: "Ver faturas",
        date: b.date,
      };
      pending.push(item);
      if (b.date >= today) upcoming.push(item);
    }
  for (const p of proposals)
    if (p.status === "published" && p.validity >= today) {
      const item: SummaryRow = {
        kind: "proposta",
        title: p.title,
        detail: brl(p.amount) + " · Válida até " + day(p.validity),
        href: p.links?.url ?? "/portal?guia=propostas",
        action: "Revisar",
        date: p.validity,
      };
      pending.push(item);
      upcoming.push(item);
    }
  const searchRows: SummaryRow[] = (school?.courses ?? [])
    .filter((c) => c.accessible)
    .map((c) => ({
      kind: "curso",
      title: c.title,
      detail: c.path || "Meus cursos",
      href: "/portal?guia=cursos&curso=" + c.id,
      action: "Ver curso",
      date: "",
    }));
  for (const service of services) {
    searchRows.push({
      kind: "servico", title: service.name, detail: "Meus serviços",
      href: "/portal?guia=servicos&servico=" + encodeURIComponent(service.id),
      action: "Ver serviço", date: "",
    });
    if (!access.support) continue;
    for (const project of service.projects) {
      if (!project.canApprove) continue;
      for (const delivery of project.deliveries) {
        if (delivery.state !== "review") continue;
        const review: SummaryRow = {
          kind: "servico", reviewService: service.name, title: delivery.title,
          detail: service.name + " · Aguardando aprovação",
          href: "/portal?guia=agency#entrega-" + delivery.id,
          action: "Ver prévia", date: delivery.due ?? "",
        };
        pending.push(review);
        if (review.date && review.date >= today) upcoming.push(review);
      }
    }
  }
  let active = 0;
  for (const c of access.finance ? (sales?.contracts ?? []) : []) {
    const href = "/portal?guia=contratos&contrato=" + c.id;
    if (c.state === "pending" && c.ends_on > today)
      pending.push({
        kind: "contrato",
        title: c.snapshot.name,
        detail: access.manage ? "Aguardando assinatura" : "Contrato em análise",
        href,
        action: "Ver contrato",
        date: "",
      });
    if (c.accepted_at)
      history.push({
        kind: "contrato",
        title: c.snapshot.name,
        detail: "Contrato aceito",
        href,
        action: "Ver contrato",
        date: iso(c.accepted_at),
      });
    if (c.state === "active" && c.ends_on > today) {
      const last = new Date(Date.parse(c.ends_on) - 86400000)
        .toISOString()
        .slice(0, 10);
      upcoming.push({
        kind: "servico",
        title: c.snapshot.name,
        detail: "Fim da vigência · " + day(last),
        href,
        action: "Ver contrato",
        date: last,
      });
      if (c.starts_on <= today) {
        active++;
        searchRows.push({
          kind: "servico",
          title: c.snapshot.name,
          detail: "Serviço ativo",
          action: "Ver serviço",
          href: "/portal?guia=servicos&contrato=" + c.id,
          date: "",
        });
      }
    }
  }
  const labels = {
    open: "Aberta",
    progress: "Em andamento",
    waiting: "Aguardando sua resposta",
    resolved: "Resolvida",
  };
  for (const r of requests) {
    const item: SummaryRow = {
      kind: "solicitacao",
      title: r.title,
      detail: (r.serviceName || "Solicitação") + " · " + labels[r.status],
      href: "/portal?guia=solicitacoes&solicitacao=" + r.id,
      action: "Abrir",
      date: iso(r.updatedAt),
    };
    history.push(item);
    if (r.status === "waiting")
      pending.push({ ...item, action: "Responder", date: "" });
  }
  const reviews = posts[0]?.count ?? 0;
  if (reviews)
    pending.push({
      kind: "publicacao",
      title: reviews === 1 ? "1 publicação" : reviews + " publicações",
      detail: "Aguardando revisão",
      action: "Revisar",
      href: "/portal?guia=publicacoes",
      date: "",
    });
  for (const c of school?.certificates ?? [])
    history.push({
      kind: "curso",
      title: c.title,
      detail: "Certificado emitido",
      href: "/portal?guia=cursos&vista=certificados&certificado=" + c.id,
      action: "Ver certificado",
      date: c.issuedAt,
    });
  for (const m of meetings)
    upcoming.push({
      kind: "reuniao",
      title: "Reunião agendada",
      detail: when(iso(m.date)) + " · Brasília",
      date: iso(m.date),
      href: "/portal?guia=agenda",
      action: "Ver agenda",
    });
  pending.sort((a, b) => (a.date || "z").localeCompare(b.date || "z"));
  history.sort((a, b) => b.date.localeCompare(a.date));
  const stamp = (v: string) =>
    Date.parse(v.length === 10 ? v + "T23:59:59-03:00" : v);
  upcoming.sort((a, b) => stamp(a.date) - stamp(b.date));
  return {
    pending,
    settled: entries.filter(item => ["RECEIVED","CONFIRMED","RECEIVED_IN_CASH"].includes(item.status))
      .sort((a,b) => b.date.localeCompare(a.date)).slice(0, 2)
      .map((item): SummaryRow => ({
        kind: "fatura",
        title: ("serviceId" in item && item.serviceId && serviceNames.get(item.serviceId)) || item.title,
        detail: brl(item.amount) + " · Pagamento confirmado",
        action: "Ver faturas", href: "/portal?guia=financeiro", date: item.date,
      })),
    history,
    searchRows,
    upcoming,
    amount,
    checklists,
    meeting: meetings[0] ? when(iso(meetings[0].date)) : null,
    certificates: school?.certificates.length,
    course: school ? resumeCourse(school) : null,
    active: access.finance && sales ? active : undefined,
    access,
    proposals: pending.filter((i) => i.kind === "proposta").length,
  };
}
export type PortalSummary = Awaited<ReturnType<typeof portalSummary>>;
