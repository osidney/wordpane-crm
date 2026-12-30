"use client";
import { useState } from "react";
import { Tags, ChevronDown, Plus, X } from "lucide-react";
import type { TeamDirectory } from "@/lib/work-queue";
import { api, Notice, useData } from "./common";
import { listUrl, PickLabels, type Catalog } from "./prospect-lists";
import { Button } from "@/components/ui/button";
import s from "./prospect-hub.module.css";
import v from "./search.module.css";

const conditions = {
  missingSite: "Sem site na descoberta",
  newCompany: "Primeira descoberta no CRM",
  advertiser: "Anúncio na Meta",
  restaurant: "Encontrada no iFood",
  highFit: "Alta aderência com evidências",
};
type Rule = { when: keyof typeof conditions; labelId: string };
type Pipeline = {
  funnels: { id: string; name: string }[];
  stages: { id: string; name: string; funnelId: string; kind?: string }[];
};
export function SearchDestination({
  manage,
  automatic,
  afterExtraction,
  onListChange,
  onRulesChange,
}: {
  afterExtraction: React.ReactNode;
  onListChange: (name: string) => void;
  onRulesChange: () => void;
  manage: boolean;
  team: TeamDirectory;
  automatic: boolean;
}) {
  const [version, set] = useState(0);
  const { data, error } = useData<Catalog>(listUrl, version);
  const [list, setList] = useState(""),
    [name, setName] = useState(""),
    [saving, save] = useState(false),
    [message, fail] = useState(""),
    [labels, select] = useState<string[]>([]),
    [rules, update] = useState<Rule[]>([]),
    [auto, toggle] = useState(false),
    [funnel, choose] = useState(""),
    [stage, setStage] = useState("");
  const deal = auto && automatic && manage && data?.commercial;
  const pipe = useData<Pipeline>(deal ? "/api/pipeline/leads" : null);
  async function create() {
    save(true);
    fail("");
    try {
      const r = await api<{ id: string }>(listUrl, { op: "create", name });
      set((v) => v + 1);
      setList(r.id);
      onListChange(name.trim());
      setName("");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      save(false);
    }
  }
  const options = Object.entries(conditions).filter(([k]) => k !== "highFit" || automatic);
  const chosen = rules.filter((r) => automatic || r.when !== "highFit");
  return (
    <div className={[s.destination, v.destination].join(" ")}>
      <input
        type="hidden"
        name="destination"
        value={JSON.stringify({
          ...(list && list !== "new" && { listId: list }),
          ...(labels.length && { labelIds: labels }),
          ...(chosen.length && { rules: chosen }),
          ...(deal && {
            autoDeal: { funnelId: funnel, stageId: stage, confirmed: true },
          }),
        })}
      />
      <Notice error message={message || error} />
      <div className={v.pair}>
        {afterExtraction}
        <label>
          <span>Lista de destino</span>
          <select
            value={list}
            onChange={(e) => {
              const option = e.currentTarget.selectedOptions[0];
              setList(e.target.value);
              onListChange(
                e.target.value === "new"
                  ? "Nova lista"
                  : e.target.value && option
                    ? option.label
                    : "Empresas",
              );
            }}
          >
            <option value="">Salvar apenas em Empresas</option>
            {data?.lists
              .filter((l) => !l.archived)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            <option value="new">+ Nova lista</option>
          </select>
        </label>
      </div>
      {list === "new" && (
        <div className={s.inline}>
          <input
            value={name}
            maxLength={100}
            aria-label="Nome da lista"
            placeholder="Nome da nova lista"
            onChange={(e) => setName(e.target.value)}
            ref={(el) =>
              el?.setCustomValidity("Crie a lista antes de continuar ou escolha outra opção.")
            }
          />
          <Button
            type="button"
            variant="outline"
            onClick={create}
            disabled={!name.trim() || saving}
          >
            Criar lista
          </Button>
        </div>
      )}
      {manage && !!data?.labels.length && (
        <details className={s.stack}>
          <summary>
            <Tags size={16} aria-hidden /> Etiquetas e regras{" "}
            {labels.length + chosen.length > 0 ? "· " + (labels.length + chosen.length) : ""}
            <ChevronDown size={16} aria-hidden />
          </summary>
          <small>Aplique às empresas encontradas nesta extração.</small>
          <PickLabels
            items={data.labels}
            value={labels}
            onChange={(ids) => {
              select(ids);
              onRulesChange();
            }}
          />
          {rules.map((r, i) =>
            r.when === "highFit" && !automatic ? null : (
              <div key={i} className={s.inline}>
                <select
                  aria-label="Condição da regra"
                  value={r.when}
                  onChange={(e) =>
                    update(
                      rules.map((x, j) =>
                        i === j ? { ...x, when: e.target.value as Rule["when"] } : x,
                      ),
                    )
                  }
                >
                  {options.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Etiqueta da regra"
                  required
                  value={r.labelId}
                  onChange={(e) =>
                    update(rules.map((x, j) => (i === j ? { ...x, labelId: e.target.value } : x)))
                  }
                >
                  <option value="">Escolha uma etiqueta</option>
                  {data.labels.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  aria-label="Remover regra"
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    update(rules.filter((_, j) => i !== j));
                    onRulesChange();
                  }}
                >
                  <X size={15} />
                </Button>
              </div>
            ),
          )}
          {rules.length < 5 && (
            <Button
              variant="outline"
              type="button"
              size="sm"
              onClick={() => {
                update([...rules, { when: "newCompany", labelId: "" }]);
                onRulesChange();
              }}
            >
              <Plus size={14} />
              Adicionar regra
            </Button>
          )}
        </details>
      )}
      {automatic && manage && data?.commercial && (
        <>
          <label className={s.check}>
            <input type="checkbox" checked={auto} onChange={(e) => toggle(e.target.checked)} />
            Abrir negociação automaticamente quando houver alta aderência com evidências
          </label>
          {deal && (
            <>
              <small>
                O serviço da busca e o vendedor escolhido serão usados no funil. Casos ambíguos
                ficam para revisão. A mensagem continua como rascunho.
              </small>
              <Notice error message={pipe.error} />
              <div className={s.inline}>
                <select
                  required
                  aria-label="Funil"
                  value={funnel}
                  onChange={(e) => {
                    choose(e.target.value);
                    setStage("");
                  }}
                >
                  <option value="">Escolha o funil</option>
                  {pipe.data?.funnels.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <select
                  required
                  aria-label="Etapa"
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                >
                  <option value="">Etapa aberta</option>
                  {pipe.data?.stages
                    .filter((x) => x.funnelId === funnel && (!x.kind || x.kind === "open"))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </select>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
