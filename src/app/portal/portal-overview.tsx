import type { SharedService } from "@/server/customer-portal/services";
import { ServiceHome } from "./shared-services";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileSignature,
  FileText,
  GraduationCap,
  History,
  Images,
  ListChecks,
  MessagesSquare,
  Package,
  Play,
  ReceiptText,
  Video,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  brl,
  when,
  type PortalSummary,
  type SummaryRow,
} from "./portal-summary";
import "./portal-overview.css";

const icons = {
  atendimento: CalendarDays,
  contrato: FileSignature,
  proposta: FileText,
  fatura: ReceiptText,
  reuniao: Video,
  curso: Award,
  solicitacao: MessagesSquare,
  publicacao: Images,
  servico: Package,
};
const to = (key: string) => "/portal?guia=" + key;
function Waves() {
  return (
    <svg
      className="oh-waves"
      aria-hidden
      viewBox="0 0 700 220"
      preserveAspectRatio="none"
    >
      {Array.from({ length: 46 }, (_, j) => (
        <path
          key={j}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.13 + j * 0.005}
          d={`M-20 ${250 + j * 2} C 205 ${250 - j * 8} 225 ${360 - j * 3} 409 ${132 - j * 1.85} S 598 ${148 + j * 5} 745 ${-90 + j * 5}`}
        />
      ))}
    </svg>
  );
}
function Box({
  title,
  icon: Icon,
  children,
  action,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="oh-box">
      <div className="oh-cap">
        <h2>
          <Icon aria-hidden />
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
function Rows({
  rows,
  history = false,
  agenda = false,
}: {
  rows: SummaryRow[];
  history?: boolean;
  agenda?: boolean;
}) {
  return (
    <ul className={history ? "oh-history" : undefined}>
      {rows.map(({ kind, title, detail, date, href, action }, idx) => {
        const Icon = icons[kind];
        const elements = (
          <>
            <span className="oh-icon" data-kind={kind}>
              <Icon aria-hidden />
            </span>
            <span className="oh-data">
              <strong>{title}</strong>
              <small>{detail}</small>
            </span>
            {history ? (
              <time dateTime={date}>{when(date)}</time>
            ) : agenda && kind === "reuniao" ? null : (
              <span className="oh-action">{action}</span>
            )}
          </>
        );
        return (
          <li key={idx}>
            {agenda && kind === "reuniao" ? (
              <div className="oh-row">{elements}</div>
            ) : (
              <Link prefetch={false} className="oh-row" href={href}>
                {elements}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
function Stats({ data: d }: { data: PortalSummary }) {
  const metrics: [LucideIcon, string, string | number, string, string][] = [];
  if (d.active !== undefined)
    metrics.push([Package, "Serviços ativos", d.active, "servicos", "servico"]);
  if (d.access.finance)
    metrics.push(
      [Wallet, "Em aberto", brl(d.amount), "financeiro", "fatura"],
      [
        FileText,
        d.proposals === 1 ? "Proposta a revisar" : "Propostas a revisar",
        d.proposals,
        "propostas",
        "proposta",
      ],
    );
  else if (d.access.support)
    metrics.push([
      MessagesSquare,
      "Aguardam resposta",
      d.pending.filter((p) => p.kind === "solicitacao").length,
      "solicitacoes",
      "solicitacao",
    ]);
  if (d.certificates !== undefined)
    metrics.push([
      Award,
      "Certificados",
      d.certificates,
      "cursos&vista=certificados",
      "curso",
    ]);
  return metrics.length ? (
    <div className="oh-stats">
      {metrics.map(([Icon, label, value, key, kind]) => (
        <Link key={key} href={to(key)}>
          <span className="oh-icon" data-kind={kind}>
            <Icon aria-hidden />
          </span>
          <span className="oh-data">
            <small>{label}</small>
            <strong>{value}</strong>
          </span>
        </Link>
      ))}
    </div>
  ) : null;
}
function Training({
  course: c,
}: {
  course: NonNullable<PortalSummary["course"]>;
}) {
  return (
    <Box
      title="Continue aprendendo"
      icon={GraduationCap}
      action={<Link href={to("cursos")}>Meus cursos</Link>}
    >
      <div className="oh-training">
        <div className="oh-cover">
          <Waves />
          <small>{c.path ? "Trilha de aprendizagem" : "Curso"}</small>
          <strong>{c.name}</strong>
          <GraduationCap aria-hidden />
        </div>
        <div className="oh-cap">
          <b>
            {c.done} de {c.total}{" "}
            {c.path
              ? c.total === 1
                ? "curso concluído"
                : "cursos concluídos"
              : "etapas concluídas"}
          </b>
          <b>{c.percent}%</b>
        </div>
        <progress
          aria-label={"Progresso de " + c.name}
          value={c.percent}
          max={100}
        />
        {c.path && <small>{c.course}</small>}
        <Link className="portal-button" href={c.href}>
          <Play aria-hidden />
          {c.action}
        </Link>
      </div>
    </Box>
  );
}
export function PortalOverview({
  mode,
  name,
  data: d,
  services = [],
}: {
  mode: string;
  services?: SharedService[];
  name: string;
  data: PortalSummary;
}) {
  const home = mode === "inicio",
    n = d.pending.length;
  const agenda = (
    <Box
      title="Próximos compromissos e prazos"
      icon={CalendarDays}
      action={
        home ? (
          <Link href={to("agenda")}>
            Ver agenda <ArrowUpRight aria-hidden />
          </Link>
        ) : null
      }
    >
      {d.upcoming.length ? (
        <Rows agenda rows={home ? d.upcoming.slice(0, 3) : d.upcoming} />
      ) : (
        <p>Nenhum compromisso ou prazo próximo.</p>
      )}
    </Box>
  );
  if (mode === "agenda")
    return (
      <div className="oh-root">
        <div>
          <h1>Minha agenda</h1>
          <p>
            Horários de Brasília · Compromissos e prazos registrados no portal.
          </p>
        </div>
        {agenda}
      </div>
    );
  const count = n === 1 ? "1 pendência" : n + " pendências";
  return (
    <div className="oh-root">
      {home && services.length ? <ServiceHome data={d} services={services} name={name}/> : home ? (
        <>
          <div className="oh-hero">
            <Waves />
            <small>
              {new Date().toLocaleDateString("pt-BR", {
                dateStyle: "full",
                timeZone: "America/Sao_Paulo",
              })}
            </small>
            <h1>
              {name.trim()
                ? "Olá, " + name.trim().split(/\s+/)[0] + "!"
                : "Olá!"}
            </h1>
            <p>
              {n ? "Você tem " + count + "." : "Tudo em dia por aqui."}
              {d.meeting ? " Próxima reunião em " + d.meeting + "." : ""}
            </p>
            <div className="oh-actions">
              <Link
                href={to(
                  n
                    ? "pendencias"
                    : d.course
                      ? "cursos"
                      : d.access.support
                        ? "solicitacoes"
                        : "cadastro",
                )}
              >
                {n
                  ? "Ver pendências"
                  : d.course
                    ? "Meus cursos"
                    : d.access.support
                      ? "Solicitações"
                      : "Meu cadastro"}
                <ArrowRight aria-hidden />
              </Link>
              <Link href={to("agenda")}>
                <CalendarDays aria-hidden />
                Minha agenda
              </Link>
            </div>
          </div>
          <Stats data={d} />
        </>
      ) : (
        <div>
          <h1>Pendências</h1>
          <p>Acompanhe o que precisa da sua atenção.</p>
        </div>
      )}
      <div className={home ? "oh-grid" : ""}>
        <Box
          icon={ListChecks}
          title={"Pendências da conta · " + n}
          action={
            home && n ? (
              <Link href={to("pendencias")}>
                Ver todas <ArrowUpRight aria-hidden />
              </Link>
            ) : null
          }
        >
          {n ? (
            <Rows rows={home ? d.pending.slice(0, 3) : d.pending} />
          ) : (
            <p className="oh-ok">
              <CheckCircle2 aria-hidden />
              Nenhuma pendência no momento.
            </p>
          )}
        </Box>
        {home && (d.course ? <Training course={d.course} /> : agenda)}
      </div>
      {d.access.finance && (
        <small className="oh-scope">
          O resumo considera as cobranças locais. Consulte também as assinaturas
          e faturas externas no <Link href={to("financeiro")}>Financeiro</Link>.
        </small>
      )}
      {d.history.length > 0 && (
        <Box
          title="Atividade recente"
          icon={History}
          action={
            home && d.history.length > 3 ? (
              <Link href={to("pendencias") + "#historico"}>
                Ver histórico <ArrowUpRight aria-hidden />
              </Link>
            ) : null
          }
        >
          <div id="historico">
            <Rows history rows={home ? d.history.slice(0, 3) : d.history} />
          </div>
        </Box>
      )}
      {home && d.checklists.length > 0 && (
        <Box title="Andamento dos projetos" icon={ClipboardList}>
          {d.checklists.map((r, j) => (
            <div key={j} className="oh-row">
              <span className="oh-data">
                <strong>{r.label}</strong>
                <small>
                  {r.finished ? "Concluído" : "Em andamento"}
                  {r.total > 0
                    ? " · " + r.done + " de " + r.total + " etapas concluídas"
                    : ""}
                </small>
              </span>
              {r.total > 0 && (
                <progress aria-label={r.label} value={r.done} max={r.total} />
              )}
            </div>
          ))}
        </Box>
      )}
    </div>
  );
}
