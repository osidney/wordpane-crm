"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useEffect, useState } from "react";
import { ConsentReview } from "./consent-review";
import { formatPhone } from "@/lib/utils";
import { request } from "./types";
type List = {
  rows: { id: string; name: string; phone: string; reason: string }[];
  more: boolean;
};
export function ContactPicker({
  sender,
  ids,
  onSaved,
  revision,
  change,
}: {
  sender: string;
  ids: string[];
  onSaved:(added:number)=>void;
  revision: number;
  change: (ids: string[]) => void;
}) {
  const [search, S] = useState(""),
    [page, P] = useState(0),
    [only, O] = useState(false),
    [data, D] = useState<List | null>(null),
    [error, E] = useState("");
  const selection = only ? ids : undefined;
  useEffect(() => {
    let active = true;
    D(null);
    E("");
    if (!sender) return;
    const timer = setTimeout(() => {
      request<List>("", {
        op: "contacts",
        sender,
        search,
        page,
        ids: selection,
      })
        .then((r) => {
          if (!active) return;
          if (!r.rows.length && page > 0) P(page - 1);
          else D(r);
        })
        .catch((e) => {
          if (active) E(e.message);
        });
    }, 160);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [sender, search, page, selection, revision]);
  return (
    <section
      aria-label="Escolher contatos"
      className="space-y-3 rounded-xl border p-3"
    >
      <label>
        Buscar por nome ou telefone
        <input
          type="search"
          value={search}
          maxLength={150}
          onChange={(e) => {
            S(e.target.value);
            P(0);
          }}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>
          {ids.length}{" "}
          {ids.length === 1 ? "contato selecionado" : "contatos selecionados"}
        </strong>
        <label className="campaign-check">
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => {
              O(e.target.checked);
              P(0);
            }}
          />
          Mostrar só selecionados
        </label>
        {ids.length > 0 && (
          <button type="button" onClick={() => change([])}>
            Limpar seleção
          </button>
        )}
      </div>
      <p className="text-xs text-text-2">Pode selecionar contatos sem autorização para revisão. Só quem autorizou receberá a campanha.</p>
      <ConsentReview rows={data?.rows.filter(c=>ids.includes(c.id) && c.reason==="Sem autorização") ?? []} onSaved={onSaved}/>
      <div aria-live="polite">
        {!sender
          ? "Escolha uma conexão de saída."
          : error ||
            (!data
              ? "Buscando contatos…"
              : !data.rows.length
                ? "Nenhum contato encontrado."
                : "")}
      </div>
      {data?.rows.map((c) => (
        <label key={c.id} className="campaign-check border-t py-2">
          <input
            type="checkbox"
            checked={ids.includes(c.id)}
            disabled={!!c.reason && c.reason !== "Sem autorização" && !ids.includes(c.id)}
            onChange={(e) =>
              change(
                e.target.checked
                  ? [...ids, c.id]
                  : ids.filter((id) => id !== c.id),
              )
            }
          />
          <span>
            {c.name}
            <small className="block">
              {formatPhone(c.phone)} · <span className={c.reason ? "text-warning-text" : "text-success-text"}>{c.reason || "Autorizado"}</span>
            </small>
          </span>
        </label>
      ))}
      {(page > 0 || data?.more) && (
        <div className="flex items-center gap-3">
          <PageControls page={page + 1}
            previous={<button
            type="button"
            disabled={!page || !data}
            onClick={() => P(page - 1)}
          ><PageLeft aria-hidden/><span>Anterior</span></button>}
            next={<button
            type="button"
            disabled={!data?.more}
            onClick={() => P(page + 1)}
          ><span>Próxima</span><PageRight aria-hidden/></button>} />
        </div>
      )}
    </section>
  );
}
