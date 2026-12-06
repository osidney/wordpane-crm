import Link from "next/link";
import {
  ArrowUpRight, BookOpen, Bot, CalendarDays, Mail, Search, Volume2, Waves,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SessionContext } from "@/lib/auth/session";
import { integrationOverview, type IntegrationCard } from "@/server/settings/integration-overview";

const icons = {
  provider: Bot,
  audio: Waves,
  voice: Volume2,
  calendar: CalendarDays,
  mailbox: Mail,
  research: Search,
  sources: BookOpen,
};

const statusClasses = {
  active: "bg-brand-tint text-brand-text",
  idle: "bg-subtle text-text-2",
  attention: "bg-warning-soft text-warning-text",
};

function OverviewCard({ card }: { card: IntegrationCard }) {
  const Icon = icons[card.id];
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border bg-card p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text">
            <Icon size={17} aria-hidden />
          </span>
          <h3 className="font-semibold">{card.title}</h3>
        </div>
        <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", statusClasses[card.state.tone])}>
          {card.state.label}
        </span>
      </header>
      <p className="mt-3 text-sm leading-relaxed text-text-2">{card.description}</p>
      {card.facts && card.facts.length > 0 && (
        <dl className="my-4 space-y-2 rounded-xl border bg-subtle p-3 text-sm">
          {card.facts.map(({ label, value }) => (
            <div key={label} className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
              <dt className="text-text-2">{label}</dt>
              <dd className="min-w-0 break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {card.notice && <p className="my-2 text-sm text-warning-text">{card.notice}</p>}
      {card.href && (
        <div className="mt-auto pt-3">
          <Link href={card.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
            {card.action} <ArrowUpRight size={14} aria-hidden />
          </Link>
        </div>
      )}
    </article>
  );
}

export async function IntegrationOverview({ session }: { session: SessionContext }) {
  const overview = await integrationOverview(session);
  const sections = [
    { id: "provedores", title: "Provedores de inteligência artificial", cards: overview.providers },
    { id: "aplicativos", title: "Aplicativos de trabalho", cards: overview.apps },
    { id: "fontes", title: "Pesquisa e fontes do agente", cards: overview.research },
  ];
  return (
    <div className="space-y-6">
      {sections.filter(section => section.cards.length).map(({ id, title, cards }) => (
        <section key={id} aria-labelledby={id} className="space-y-3">
          <h2 id={id} className="text-base font-semibold">{title}</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {cards.map(card => <OverviewCard key={card.id} card={card} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
