"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Radar,
  ChartNoAxesCombined,
  Megaphone,
  Bot,
  ListChecks,
  Filter,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import styles from "./results.module.css";
import { useEffect, useState } from "react";
import type {
  AdsBlockDto,
  BotBlockDto,
  HygieneBlockDto,
  SalesBlockDto,
} from "@/lib/analytics";
import { AdsSection } from "./ads-section";
import { BotSection } from "./bot-section";
import { HygieneSection } from "./hygiene-section";
import { defaultRange, RangePicker, type Range } from "./range-picker";
import { SalesSection } from "./sales-section";

type Block<T> = { data: T | null; loading: boolean; error: string | null };

const inicial = <T,>(): Block<T> => ({
  data: null,
  loading: true,
  error: null,
});

/**
 * Pide un bloque y lo deja en su estado. Mientras llega, CONSERVA lo anterior
 * (la sección lo atenúa): vaciar en cada cambio de rango haría saltar la
 * pantalla. Una respuesta que llega tarde, de un rango que ya no es el
 * elegido, se descarta con el `AbortSignal`.
 */
async function cargar<T>(
  url: string,
  set: (update: (prev: Block<T>) => Block<T>) => void,
  signal: AbortSignal,
): Promise<void> {
  set((prev) => ({ ...prev, loading: true, error: null }));
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch {
    if (signal.aborted) return;
    set(() => ({
      data: null,
      loading: false,
      error: "Não foi possível carregar. Verifique a conexão.",
    }));
    return;
  }
  const body = (await res.json().catch(() => null)) as
    | (T & { error?: { message?: string } })
    | null;
  if (signal.aborted) return;
  if (!res.ok || !body) {
    set(() => ({
      data: null,
      loading: false,
      error:
        body?.error?.message ?? "Não foi possível calcular estes indicadores.",
    }));
    return;
  }
  set(() => ({ data: body, loading: false, error: null }));
}

/**
 * 019 — Pantalla Resultados.
 *
 * Cada bloque carga por su cuenta: son una veintena de consultas repartidas en
 * cuatro grupos, y en una sola respuesta el más lento retrasaría a los tres
 * rápidos. Así la pantalla pinta en cascada y un bloque roto muestra su propio
 * error sin tumbar el resto.
 */
export function ResultsClient({
  prospecting,
  funnels,
  currency,
  agenda,
  today,
  timezone,
}: {
  prospecting?: boolean;
  funnels: { id: string; name: string }[];
  currency: string;
  agenda: boolean;
  /** Hoy en la zona del negocio (`YYYY-MM-DD`), resuelto en el servidor. */
  today: string;
  timezone: string;
}) {
  const [range, setRange] = useState<Range>(() => defaultRange(today));
  const [sales, setSales] = useState<Block<SalesBlockDto>>(inicial);
  const [ads, setAds] = useState<Block<AdsBlockDto>>(inicial);
  const [bot, setBot] = useState<Block<BotBlockDto>>(inicial);
  const [hygiene, setHygiene] = useState<Block<HygieneBlockDto>>(inicial);

  const [selected, setSelected] = useState<string[]>([]);
  const [tab, setTab] = useState("Vendas");
  useEffect(() => {
    const ctl = new AbortController();
    const params = new URLSearchParams({ from: range.from, to: range.to });
    for (const id of selected) params.append("funil", id);
    setSales(inicial());
    void cargar("/api/analytics/sales?" + params, setSales, ctl.signal);
    return () => ctl.abort();
  }, [range, selected]);
  useEffect(() => {
    const ctl = new AbortController();
    const q = `from=${range.from}&to=${range.to}`;

    void cargar(`/api/analytics/ads?${q}`, setAds, ctl.signal);
    void cargar(`/api/analytics/bot?${q}`, setBot, ctl.signal);
    return () => ctl.abort();
  }, [range]);

  // La higiene describe el AHORA: no depende del rango elegido.
  useEffect(() => {
    const ctl = new AbortController();
    void cargar("/api/analytics/hygiene", setHygiene, ctl.signal);
    return () => ctl.abort();
  }, []);

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <PageHeader variant="featured"
          icon={ChartNoAxesCombined}
          title="Resultados"
          description={
            tab === "Vendas"
              ? "Desempenho comercial por período e funil."
              : "Indicadores gerais da equipe."
          }
          actions={
            tab !== "Pendências" ? (
              <RangePicker
                value={range}
                onChange={setRange}
                today={today}
                timezone={timezone}
              />
            ) : undefined
          }
        />
        <nav aria-label="Áreas de resultados" className={styles.tabs}>
          {[
            { label: "Vendas", Icon: ChartNoAxesCombined },
            { label: "Origem e anúncios", Icon: Megaphone },
            { label: "Agente", Icon: Bot },
            { label: "Pendências", Icon: ListChecks },
          ].map(({ label, Icon }) => (
            <button
              key={label}
              aria-pressed={tab === label}
              onClick={() => setTab(label)}
            >
              <Icon size={16} aria-hidden />
              {label}
            </button>
          ))}
          {prospecting && (
            <Link
              href="/prospeccao?aba=resultados"
              className={styles.externalTab}
              title="Abrir painel de resultados de Prospecção"
            >
              <Radar size={16} aria-hidden />
              Prospecção
              <ArrowUpRight size={13} aria-hidden />
            </Link>
          )}
        </nav>
        {tab === "Vendas" && (
          <>
            <section
              aria-label="Funis de vendas"
              className="space-y-3 rounded-2xl border bg-card p-4"
            >
              <h2 className="flex items-center gap-2 font-semibold">
                <Filter size={16} aria-hidden />
                Funis de vendas
              </h2>
              <div className={styles.filters}>
                <button
                  aria-pressed={!selected.length}
                  onClick={() => setSelected([])}
                >
                  Todos os funis
                </button>
                {funnels.map((f) => (
                  <button
                    key={f.id}
                    aria-pressed={selected.includes(f.id)}
                    onClick={() =>
                      setSelected((ids) =>
                        ids.includes(f.id)
                          ? ids.filter((id) => id !== f.id)
                          : [...ids, f.id],
                      )
                    }
                  >
                    {f.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-text-2">
                Selecione um ou mais funis. Os indicadores consideram o funil
                atual de cada negociação.
              </p>
            </section>
            <SalesSection {...sales} currency={currency} />
          </>
        )}
        {tab === "Origem e anúncios" && <AdsSection {...ads} />}
        {tab === "Agente" && <BotSection {...bot} agenda={agenda} />}
        {tab === "Pendências" && (
          <HygieneSection {...hygiene} currency={currency} />
        )}
      </div>
    </main>
  );
}
