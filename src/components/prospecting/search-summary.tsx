"use client";

import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  FolderInput,
  History,
  Layers,
  MapPin,
  Plug,
  Search,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cadences, modes, Notice, sources, usd, type Apify } from "./common";
import s from "./prospecting.module.css";
import v from "./search.module.css";

const nextStep = {
  collect: "Nenhuma mensagem será enviada.",
  task: "O CRM criará tarefas para contato humano.",
  review: "Revise as abordagens antes de enviar.",
  auto: "O envio automático respeita as autorizações e os limites configurados.",
};

type SummaryProps = {
  data: Apify;
  selected: (keyof typeof sources)[];
  region: string;
  destination: string;
  limit: number;
  frequency: keyof typeof cadences;
  manage: boolean;
  consented: boolean;
  setConsented: (accepted: boolean) => void;
  mode: keyof typeof modes | "collect";
  mission: boolean;
  busy: boolean;
  enrichSites: boolean;
  error: string;
  notice: string;
  onHistory: () => void;
};

export function SearchSummary({
  data,
  selected,
  region,
  destination,
  limit,
  frequency,
  manage,
  consented,
  setConsented,
  mode,
  mission,
  busy,
  enrichSites,
  error,
  notice,
  onHistory,
}: SummaryProps) {
  const cost = data.maxChargeUsd * selected.length;
  const available = Math.max(0, data.monthlyBudgetUsd - data.reservedUsd);
  const overBudget = cost > available + 0.000001;
  const validLimit = Number.isInteger(limit) && limit >= 1 && limit <= data.maxResults;
  // O enriquecimento de sites consome orçamento, mas complementa as empresas encontradas.
  const total = limit * (selected.length - Number(enrichSites));
  const canSearch = data.configured && validLimit && total > 0 && !overBudget;
  return (
    <aside aria-label="Resumo da busca" className={v.summary}>
      <header className={v.banner}>
        <h2>
          <ClipboardList size={18} aria-hidden /> Resumo da busca
        </h2>
        <div aria-live="polite" aria-atomic="true">
          <strong>
            {!selected.length
              ? "Selecione uma fonte"
              : !validLimit
                ? "Revise o limite"
                : total === 1
                  ? "Até 1 resultado"
                  : "Até " + total.toLocaleString("pt-BR") + " resultados"}
          </strong>
          <p>
            {selected.length} {selected.length === 1 ? "fonte" : "fontes"} · {cadences[frequency]}
          </p>
        </div>
      </header>
      <div className={v.summaryBody}>
        <dl className={v.facts}>
          <div>
            <dt>
              <Layers size={17} aria-hidden />
              Fontes
            </dt>
            <dd>{selected.map((k) => sources[k]).join(", ") || "Nenhuma"}</dd>
          </div>
          <div>
            <dt>
              <MapPin size={17} aria-hidden />
              Região
            </dt>
            <dd>{region.trim() || "Não informada"}</dd>
          </div>
          <div>
            <dt>
              <FolderInput size={17} aria-hidden />
              Destino
            </dt>
            <dd>{destination}</dd>
          </div>
        </dl>
        <section className={v.budget}>
          <h3>
            <Wallet size={17} aria-hidden />
            Orçamento da busca
          </h3>
          <div className={v.cost}>
            <strong>{usd(cost)}</strong> limite por execução
          </div>
          <progress
            className={v.progress}
            aria-label="Orçamento mensal reservado após esta busca"
            max={Math.max(0.01, data.monthlyBudgetUsd)}
            value={Math.min(data.monthlyBudgetUsd, data.reservedUsd + cost)}
          />
          <div className={v.balance}>
            Disponível no mês <strong>{usd(available)}</strong>
          </div>
          <details className={v.breakdown}>
            <summary>Como o custo é calculado?</summary>
            <p>
              {selected.length} {selected.length === 1 ? "fonte" : "fontes"} ×{" "}
              {usd(data.maxChargeUsd)} de limite por fonte. O valor cobrado depende dos resultados e
              do modelo de cada fonte. Orçamento mensal de {usd(data.monthlyBudgetUsd)}.
            </p>
          </details>
        </section>
        {overBudget && (
          <Notice
            error
            message="O custo máximo excede o saldo do mês. Reduza as fontes ou ajuste o orçamento do módulo."
          />
        )}
        {data.configured ? (
          <div className={v.connected}>
            <CheckCircle2 size={16} aria-hidden /> Apify configurado
          </div>
        ) : (
          <div className={v.connect}>
            <Plug size={16} aria-hidden />
            {manage ? (
              <Link href="/settings/modules/prospecting">Conectar o Apify</Link>
            ) : (
              "Peça ao administrador para conectar o Apify."
            )}
          </div>
        )}
        <label className={v.consent}>
          <input
            name="consent"
            type="checkbox"
            checked={consented}
            disabled={!canSearch || busy}
            onChange={(e) => setConsented(e.target.checked)}
            required
          />
          <span>
            Autorizo a busca até o limite de <strong>{usd(cost)}</strong> por execução.
          </span>
        </label>
        <Notice message={error} error />
        <Notice message={notice} />
        {notice && (
          <button type="button" className={s.link} onClick={onHistory}>
            <History size={15} /> Consultar histórico
          </button>
        )}
        <Button className={v.submit} type="submit" disabled={!canSearch || busy || !consented}>
          <Search size={17} aria-hidden />{" "}
          {busy ? "Aguarde…" : mission ? "Iniciar missão" : "Iniciar busca"}
        </Button>
        <p className={v.after}>{nextStep[mode]}</p>
      </div>
    </aside>
  );
}
