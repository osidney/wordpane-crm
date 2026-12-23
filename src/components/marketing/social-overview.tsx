import {
  CalendarClock,
  Send,
  FileText,
  Zap,
  ArrowRight,
  Sparkles,
  MessageCircle,
  GitBranch,
  CircleAlert,
  Clock3,
} from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { Button } from "@/components/ui/button";
import { editorialSummary, type SocialSection } from "@/lib/social-hub";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import type { Entry } from "@/server/marketing/social-actions";
import s from "./marketing.module.css";

export type AutomationSnapshot = {
  matched?: number;
  contacted?: number;
  opportunities?: number;
  active: number;
  pending: number;
  top: { id: string; name: string; leads: number }[];
};
export function SocialOverview({
  entries,
  overview,
  connected,
  open,
  go,
  format,
  account,
  labels,
}: {
  entries: Entry[];
  overview?: AutomationSnapshot;
  connected: boolean;
  open: (item: Entry) => void;
  go: (dest: SocialSection) => void;
  format: (date: string) => string;
  account: (id: string) => string;
  labels: Record<string, string>;
}) {
  const data = editorialSummary(entries);
  const next = data.next[0];
  const [tip, destination, cta]: [string, SocialSection, string] = !connected
    ? [
        "Escolha a conexão para acompanhar suas publicações.",
        "contas",
        "Ver contas",
      ]
    : data.review.length
      ? [
          "Confira as publicações que precisam de revisão antes de preparar novos envios.",
          "biblioteca",
          "Ver biblioteca",
        ]
      : !next && data.drafts
        ? [
            "Você tem rascunhos disponíveis e nenhuma publicação agendada. Escolha o próximo conteúdo.",
            "biblioteca",
            "Revisar rascunhos",
          ]
        : next
          ? [
              "Próxima publicação em " +
                format(next.document.schedule!) +
                ". Confira os próximos dias no calendário.",
              "calendario",
              "Ver calendário",
            ]
          : [
              "Comece com uma ideia. No Estúdio, use a IA para preparar a legenda e a arte da publicação.",
              "criar",
              "Criar conteúdo",
            ];
  const row = (e: Entry) => (
    <button
      key={e.id}
      type="button"
      onClick={() => open(e)}
      className="flex min-w-0 items-center gap-3 border-t py-3 text-left hover:text-brand-text focus-visible:outline-2"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-subtle text-brand-text">
        {e.state === "scheduled" ? (
          <Clock3 size={18} />
        ) : (
          <FileText size={18} />
        )}
      </span>
      <span className="grid min-w-0 flex-1 gap-1">
        <strong className="line-clamp-2">
          {e.document.caption || "Sem legenda"}
        </strong>
        <small>
          {labels[e.state] ?? e.state} ·{" "}
          {format(e.document.schedule || e.created)}
        </small>
        <small className="truncate">
          {e.document.accounts.map(account).join(", ")}
        </small>
      </span>
      <ArrowRight size={16} />
    </button>
  );
  return (
    <>
      <div className="grid gap-2">
        <MetricGrid>
          <Metric
            label="Publicadas"
            value={connected ? data.published : "—"}
            icon={Send}
          />
          <Metric
            label="Agendadas"
            value={connected ? data.scheduled : "—"}
            icon={CalendarClock}
            tone="blue"
          />
          <Metric
            label="Rascunhos"
            value={connected ? data.drafts : "—"}
            icon={FileText}
            tone="violet"
          />
          <Metric
            label="Para revisar"
            value={connected ? data.review.length : "—"}
            icon={CircleAlert}
            tone="amber"
          />
        </MetricGrid>
        <small>
          Biblioteca da conexão selecionada · até 500 publicações carregadas.
        </small>
      </div>
      <section className="wp-advisor flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="grid gap-2">
          <strong className="flex items-center gap-2">
            <Sparkles size={18} />
            Próximo passo
          </strong>
          <p>{tip}</p>
        </div>
        <Button className="crm-band-button" onClick={() => go(destination)}>
          {cta}
          <ArrowRight size={15} />
        </Button>
      </section>
      <div className={s.two}>
        <section className={s.card}>
          <div className={s.between}>
            <h2>Próximas publicações</h2>
            <Button variant="ghost" size="sm" onClick={() => go("calendario")}>
              Calendário <ArrowRight size={14} />
            </Button>
          </div>
          {data.next.length ? (
            data.next.map(row)
          ) : (
            <p>
              {connected
                ? "Nenhuma publicação agendada nesta biblioteca."
                : "Selecione uma conexão."}
            </p>
          )}
          {data.review.length > 0 && (
            <>
              <h3>Precisam de revisão</h3>
              {data.review.slice(0, 3).map(row)}
            </>
          )}
        </section>
        <section className={s.card}>
          <div className={s.between}>
            <h2>Publicações recentes</h2>
            <Button variant="ghost" size="sm" onClick={() => go("biblioteca")}>
              Biblioteca <ArrowRight size={14} />
            </Button>
          </div>
          {entries.length ? (
            entries.slice(0, 4).map(row)
          ) : (
            <p>
              {connected
                ? "Seu primeiro rascunho aparecerá aqui."
                : "Selecione uma conexão."}
            </p>
          )}
        </section>
      </div>
      {overview && (
        <section className={s.card}>
          <div className={s.between}>
            <h2>Automações do Instagram</h2>
            <a
              className="font-semibold text-brand-text"
              href={instagramWorkspaceHref + "?guia=resultados"}
            >
              Ver resultados →
            </a>
          </div>
          <small>
            Regras ativas na conta atual. Atividade da empresa nos últimos 30
            dias, em todas as conexões do Instagram.
          </small>
          <MetricGrid>
            <Metric label="Regras ativas" icon={Zap} value={overview.active} />
            <Metric
              label="Comentários com gatilho"
              icon={MessageCircle}
              tone="blue"
              value={overview.matched ?? "—"}
            />
            <Metric
              label="Contatos no Direct"
              icon={Send}
              tone="violet"
              value={overview.contacted ?? "—"}
            />
            <Metric
              label="Oportunidades criadas"
              icon={GitBranch}
              tone="teal"
              value={overview.opportunities ?? "—"}
            />
          </MetricGrid>
          <div className={s.between}>
            <a
              className="font-semibold text-brand-text"
              href={
                instagramWorkspaceHref + "?guia=comentarios&respostas=pendentes"
              }
            >
              {overview.pending} sem resposta pública · Todos os períodos →
            </a>
            <a
              className="font-semibold text-brand-text"
              href="/inbox?canal=instagram"
            >
              Abrir Caixa de entrada →
            </a>
          </div>
          {overview.top.length > 0 && <h3>Regras com mais oportunidades</h3>}
          {overview.top.map((rule) => (
            <a
              key={rule.id}
              href={
                instagramWorkspaceHref +
                "?guia=resultados&automacao=" +
                encodeURIComponent(rule.id)
              }
              className={s.between}
            >
              <strong>{rule.name}</strong>
              <span>
                {rule.leads}{" "}
                {rule.leads === 1 ? "oportunidade" : "oportunidades"} →
              </span>
            </a>
          ))}
        </section>
      )}
    </>
  );
}
