"use client";
import { useState } from "react";
import s from "./center.module.css";
export function ModuleBrowser({
  items,
}: {
  items: { id: string; name: string; active: boolean; card: React.ReactNode }[];
}) {
  const [q, search] = useState(""),
    [tab, choose] = useState("Todos");
  const fold = (x: string) =>
    x
      .normalize("NFD")
      .replace(/[\u0300-\u036f-]/g, "")
      .toLowerCase();
  const results = items.filter(
    (x) =>
      fold(x.name).includes(fold(q.trim())) &&
      (tab === "Todos" || x.active === (tab === "Ativos")),
  );
  return (
    <div className={s.page + " w-full"}>
      <div className={s.head + " " + s.moduleFilters}>
        <div className={s.tabs}>
          {["Todos", "Ativos", "Disponíveis"].map((n) => (
            <button key={n} aria-pressed={tab === n} onClick={() => choose(n)}>
              {n}
            </button>
          ))}
        </div>
        <label>
          <input
            type="search"
            aria-label="Buscar módulo"
            placeholder="Buscar módulo"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {!results.length && <p>Nenhum módulo encontrado.</p>}
      {[true, false].map((active) => {
        const rows = results.filter((x) => x.active === active);
        return rows.length ? (
          <section key={String(active)} className={s.stack}>
            <h2>
              {active ? "Módulos ativos" : "Disponíveis para ativar"} ·{" "}
              {rows.length}
            </h2>
            <div className={s.grid}>{rows.map((x) => x.card)}</div>
          </section>
        ) : null;
      })}
    </div>
  );
}
