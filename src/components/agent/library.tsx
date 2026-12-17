"use client";

import { useState } from "react";
import {
  ListChecks,
  ArrowRight,
  MessageCircle,
  ShieldCheck,
  ChevronRight,
  Check,
  UserRoundPlus,
  UsersRound,
  ArrowDown,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { commercialTeam } from "@/lib/agent-commercial";
import { type Template } from "@/lib/agent-catalog";
import { useCatalogBrowser } from "./catalog-browser";
import { tools, type Team, type Directory } from "@/lib/agent-team";
import type { CatalogResources } from "@/lib/catalog-resources";
import { Portrait } from "./portrait";
import { InstallTemplate } from "./install-template";
import { muted, row, stamp } from "./team-ui";

const badges: Record<string, string> = {
  Comercial: "bg-brand-tint text-brand-text",
  Atendimento: "bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  Operações:
    "bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  Financeiro:
    "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  Marketing: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
};
type Selection = { items: Template[]; title: string };
function Detail({ item }: { item: Template }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center gap-4">
        <Portrait policy={item.agent.policy} className="size-20 rounded-2xl" />
        <div>
          <p className="mb-1 font-bold">{item.agent.role}</p>
          <p className="text-text-2">{item.focus}</p>
        </div>
      </div>
      <div className="space-y-2 rounded-2xl bg-subtle p-4">
        <h4 className="mb-3 flex items-center gap-2 text-xs font-bold">
          <MessageCircle size={15} />
          Exemplo de conversa
        </h4>
        <p className="mr-auto w-fit max-w-[90%] rounded-xl rounded-tl-sm border bg-card p-3">
          {item.example.customer}
        </p>
        <p className="ml-auto w-fit max-w-[90%] rounded-xl rounded-tr-sm border bg-brand-tint p-3">
          <strong className="mb-1 block text-xs text-brand-text">
            {item.agent.name} · IA
          </strong>
          {item.example.reply}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          { title: "Habilidades", lines: item.skills, Icon: ListChecks },
          {
            title: "Limites de atuação",
            lines: item.limits,
            Icon: ShieldCheck,
          },
        ].map(({ title, lines, Icon }) => (
          <div key={title}>
            <h4 className="flex items-center gap-2 font-bold">
              <Icon size={17} className="text-brand-text" />
              {title}
            </h4>
            <ul className="mt-2 space-y-2">
              {lines.map((line) => (
                <li key={line} className="flex gap-2 text-text-2">
                  <Check size={14} className="mt-1 shrink-0 text-brand-text" />
                  {line}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
        <div>
          <p className={muted}>Canal sugerido</p>
          <strong>
            {item.slug === "maya"
              ? "Instagram · Direct"
              : item.category === "Marketing"
                ? "WhatsApp ou Instagram"
                : "WhatsApp"}
          </strong>
        </div>
        <div>
          <p className={muted}>Modelo recomendado</p>
          <strong>Modelo padrão da empresa</strong>
        </div>
        <div className="sm:col-span-2">
          <p className={muted}>Intenções de entrada</p>
          <p>{item.keywords.split(",").join(" · ")}</p>
        </div>
        {item.agent.policy?.bookingNotice && (
          <p className="sm:col-span-2">
            Agenda · {item.agent.policy.bookingNotice} h de antecedência, até{" "}
            {item.agent.policy.bookingDays} dias. Os limites mais restritivos da
            empresa prevalecem.
          </p>
        )}
      </div>
      <div className="border-t pt-4">
        <h4 className="font-semibold">Permissões sugeridas</h4>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {item.agent.permissions.map((p) => (
            <span key={p} className="rounded-lg border px-2 py-1 text-xs">
              {tools[p]}
            </span>
          ))}
        </div>
        <p className={muted + " mt-2"}>
          As ações começam com revisão humana. Os recursos disponíveis dependem
          das integrações da empresa.
        </p>
      </div>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-semibold">
          Personalidade e instruções
        </summary>
        <p className="my-3 font-medium text-brand-text">{item.agent.tone}</p>
        <p className="whitespace-pre-line leading-relaxed">
          {item.agent.instructions}
        </p>
      </details>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-semibold">
          Cenários do Laboratório ({item.scenarios.length})
        </summary>
        {item.scenarios.map((s) => (
          <div key={s.text} className="mt-3">
            <p>{s.text}</p>
            <p className={muted}>{s.expected}</p>
          </div>
        ))}
      </details>
    </div>
  );
}
function Profiles({ items }: { items: Template[] }) {
  return (
    <div className="flex -space-x-2">
      {items.slice(0, 4).map((t) => (
        <Portrait
          key={t.slug}
          policy={t.agent.policy}
          className="size-12 rounded-full border-2 border-card"
        />
      ))}
      {items.length > 4 && (
        <span className="grid size-12 place-items-center rounded-full border-2 border-card bg-subtle text-sm font-semibold">
          +{items.length - 4}
        </span>
      )}
    </div>
  );
}
export function Library({
  teams,
  team,
  options,
  apply,
}: {
  teams: boolean;
  team: Team;
  options: Directory;
  apply: (value: Team) => void;
}) {
  const browser = useCatalogBrowser(teams, team);
  const [selection, select] = useState<Selection>();
  const [install, configure] = useState<Selection>();
  const [loading, setLoading] = useState(false);
  const [resources, setResources] = useState<CatalogResources>();
  const [error, report] = useState("");
  async function start(value: Selection) {
    report("");
    setLoading(true);
    try {
      const res = await fetch("/api/agent/catalog-resources", {
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw Error();
      setResources(await res.json());
      select(undefined);
      configure(value);
    } catch {
      report(
        "Não foi possível consultar os recursos da empresa. Tente novamente.",
      );
    } finally {
      setLoading(false);
    }
  }
  const card =
    "flex min-w-0 flex-col rounded-2xl border bg-card transition-shadow hover:shadow-sm";
  const group = selection && selection.items.length > 1;
  return (
    <section className="min-w-0 space-y-4">
      <div className={row}>
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            {teams ? "Equipes prontas" : "Biblioteca de agentes"}{" "}
            <span className={stamp}>{browser.total}</span>
          </h2>
          <p className={muted}>
            {teams
              ? "Adicione especialistas com regras de entrada e transferências entre eles."
              : "Escolha um especialista, personalize o atendimento e teste no Laboratório antes de publicar."}
          </p>
        </div>
      </div>
      {browser.toolbar}
      {error && !selection && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!browser.total ? (
        <p role="status" className="rounded-xl border p-6 text-center">
          Nenhum resultado. Revise os filtros acima.
        </p>
      ) : teams ? (
        <div
          className={
            browser.list
              ? "grid gap-3"
              : "grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,350px),1fr))]"
          }
        >
          {browser.groups.map((p) => {
            const items = p.items;
            const value = { items, title: p.name };
            return (
              <article className={card + " gap-3 p-5"} key={p.name}>
                <div className={row}>
                  <Profiles items={items} />
                  {browser.favorite(p.name, p.name)}
                  <span className={stamp}>{items.length} agentes</span>
                </div>
                <h3 className="text-base font-bold">{p.name}</h3>
                <p className="flex-1 text-text-2">{p.focus}</p>
                <p className="rounded-xl bg-subtle p-3 text-xs font-medium leading-6">
                  {items
                    .map((t) => p.name === commercialTeam ? t.agent.name.split(" ")[0] : t.agent.name)
                    .join(" → ")}
                </p>
                <div className={row + " border-t pt-3"}>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={loading}
                    onClick={() => select(value)}
                  >
                    Ver fluxo
                  </Button>
                  <Button
                    size="sm"
                    disabled={loading}
                    onClick={() => start(value)}
                  >
                    Usar equipe <ArrowRight size={14} />
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div
          className={
            browser.list
              ? "grid gap-3"
              : "grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))]"
          }
        >
          {browser.agents.map((t) => {
            const value = { items: [t], title: t.agent.name };
            const count = team.agents.filter(
              (a) => a.policy?.template === t.slug,
            ).length;
            return (
              <article
                key={t.slug}
                className={
                  card + (browser.list ? " md:flex-row md:items-center" : "")
                }
              >
                <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
                  <div className="flex items-center gap-3">
                    <Portrait
                      policy={t.agent.policy}
                      className="size-16 rounded-2xl"
                    />
                    <div>
                      <h3 className="text-lg font-bold">{t.agent.name}</h3>
                      <p className="text-sm font-medium text-text-2">
                        {t.agent.role}
                      </p>
                    </div>
                    {browser.favorite(t.slug, t.agent.name)}
                  </div>
                  <p className="flex-1 leading-relaxed text-text-2">
                    {t.focus}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        "rounded-lg px-2 py-1 text-xs font-semibold " +
                        badges[t.category]
                      }
                    >
                      {t.category}
                    </span>
                    <span className={muted}>
                      {count
                        ? "Na equipe · " + count
                        : t.scenarios.length + " cenários de teste"}
                    </span>
                  </div>
                </div>
                <div
                  className={
                    row +
                    " border-t px-4 py-3" +
                    (browser.list ? " md:border-t-0" : "")
                  }
                >
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={loading}
                    onClick={() => select(value)}
                  >
                    Ver perfil <ChevronRight size={14} />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-brand-text"
                    disabled={loading}
                    onClick={() => start(value)}
                  >
                    <UserRoundPlus size={15} />
                    Usar modelo
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {browser.pagination}
      {loading && (
        <p role="status" className={muted}>
          Consultando recursos da empresa…
        </p>
      )}
      {selection && (
        <CrmDialog
          wide
          title={selection.title}
          description={
            group
              ? "Fluxo sugerido de atendimento"
              : selection.items[0]!.category
          }
          icon={group ? UsersRound : Sparkles}
          busy={loading}
          onClose={() => {
            select(undefined);
            report("");
          }}
          footer={
            <>
              <Button
                variant="outline"
                disabled={loading}
                onClick={() => {
                  select(undefined);
                  report("");
                }}
              >
                Voltar
              </Button>
              <Button disabled={loading} onClick={() => start(selection)}>
                {loading
                  ? "Consultando…"
                  : group
                    ? "Usar equipe"
                    : "Usar modelo"}
                <ArrowRight size={15} />
              </Button>
            </>
          }
        >
          {error && (
            <p role="alert" className="mb-3 text-destructive">
              {error}
            </p>
          )}
          {group ? (
            <div className="space-y-2">
              <p className={muted}>
                Cada especialista tem palavras de entrada próprias. A
                transferência depende da mensagem, das regras e da aprovação
                configurada.
              </p>
              {selection.title === commercialTeam && (
                <div className="rounded-xl bg-brand-tint p-3 text-sm">
                  <strong>Como usar com Prospecção</strong>
                  <p className="mt-1">
                    Depois de publicar a equipe e ativar a central, escolha
                    Helena, Lucas ou Caio em Prospecção para preparar rascunhos
                    com os dados das empresas. Instalar a equipe não inicia
                    pesquisas, ligações ou envios.
                  </p>
                </div>
              )}
              {selection.items.map((item, i) => (
                <div key={item.slug}>
                  {i > 0 && (
                    <ArrowDown
                      className="my-2 ml-7 text-brand-text"
                      size={18}
                    />
                  )}
                  <details className="rounded-xl border p-3">
                    <summary className="cursor-pointer">
                      <span className="inline-flex items-center gap-3 align-middle">
                        <Portrait
                          policy={item.agent.policy}
                          className="size-10 rounded-xl"
                        />
                        <span>
                          <strong>{item.agent.name}</strong>
                          <span className={"block " + muted}>
                            {item.agent.role}
                          </span>
                        </span>
                      </span>
                    </summary>
                    <div className="mt-3 border-t pt-3">
                      <Detail item={item} />
                    </div>
                  </details>
                </div>
              ))}
            </div>
          ) : (
            <Detail item={selection.items[0]!} />
          )}
        </CrmDialog>
      )}
      {install && resources && (
        <InstallTemplate
          selection={install.items}
          title={install.title}
          team={team}
          options={options}
          resources={resources}
          close={() => configure(undefined)}
          apply={(value) => {
            browser.recent(teams ? install.title : install.items[0]!.slug);
            apply(value);
          }}
        />
      )}
    </section>
  );
}
