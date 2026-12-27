"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowRight,
  Layers3,
  Pencil,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { segmentFilter, type SegmentFilter } from "@/lib/label-segments";

const field =
  "min-w-0 max-w-full rounded-xl border bg-background px-3 py-2 text-sm";
const endpoint = "/api/labels/segments";
type Option = { id: string; name: string };
type Segment = Option & SegmentFilter & { total: number };
type Overview = {
  segments: Segment[];
  labels: (Option & { category: string })[];
  manage: boolean;
};
const blank: Segment = {
  id: "",
  name: "",
  total: 0,
  included: [],
  excluded: [],
  mode: "all",
  days: 0,
};
async function request(body?: unknown, overview = false, signal?: AbortSignal) {
  const response = await fetch(endpoint + (overview ? "?overview" : ""), {
    cache: "no-store",
    signal,
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(
      data.error?.message || "Não foi possível consultar os segmentos.",
    );
  return data;
}
export function SegmentSelector({
  value,
  onChange,
  unrestricted = false,
}: {
  value: string;
  onChange: (id: string) => void;
  unrestricted?: boolean;
}) {
  const [options, set] = useState<Option[]>([]),
    [failed, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request(undefined, false, controller.signal)
      .then((d) => set(unrestricted && !d.unrestricted ? [] : d.segments))
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [unrestricted]);
  return (
    <select
      className={field}
      aria-label="Segmento dinâmico"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">
        {failed ? "Segmentos indisponíveis" : "Todos os segmentos"}
      </option>
      {value && !options.some((o) => o.id === value) && (
        <option value={value} disabled>
          Segmento indisponível
        </option>
      )}
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

export function LabelSegments() {
  const [data, setData] = useState<Overview>(),
    [draft, edit] = useState<Segment>(),
    [archive, ask] = useState<Segment>(),
    [version, refresh] = useState(0),
    [busy, wait] = useState(false),
    [error, report] = useState(""),
    [preview, show] = useState<{ total: number; sample: string[] }>();
  useEffect(() => {
    const controller = new AbortController();
    request(undefined, true, controller.signal)
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) report(e.message);
      });
    return () => controller.abort();
  }, [version]);
  function open(item?: Segment) {
    edit(item);
    ask(undefined);
    report("");
    show(undefined);
  }
  async function run(op: "save" | "archive" | "preview") {
    wait(true);
    report("");
    try {
      const result = await request(
        op === "archive"
          ? { op, id: archive?.id }
          : {
              op,
              name: draft?.name,
              id: draft?.id || undefined,
              filter: draft,
            },
      );
      if (op === "preview") show(result);
      else {
        open();
        refresh((n) => n + 1);
      }
    } catch (e) {
      report(e instanceof Error ? e.message : "Tente novamente.");
    } finally {
      wait(false);
    }
  }
  const label = (id: string) =>
    data?.labels.find((l) => l.id === id)?.name || "Etiqueta indisponível";
  const alert = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );
  return (
    <section className="space-y-4 rounded-2xl border bg-background p-5 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Layers3 size={18} className="text-brand-text" />
            Segmentos dinâmicos
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Combine etiquetas e tempo sem interação. O público acompanha as
            mudanças nos contatos.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Atualizar segmentos"
            onClick={() => {
              report("");
              refresh((n) => n + 1);
            }}
          >
            <RefreshCw size={15} />
          </Button>
          {data?.manage && (
            <Button onClick={() => open(blank)}>
              <Plus size={16} />
              Novo segmento
            </Button>
          )}
        </div>
      </header>
      {!draft && !archive && alert}
      {!data && !error && <p role="status">Carregando segmentos…</p>}
      {data && !data.segments.length && (
        <div className="rounded-xl border border-dashed bg-subtle px-5 py-8 text-center text-sm">
          <Users className="mx-auto mb-3 text-brand-text" />
          <b>Nenhum segmento criado</b>
          <p className="mt-1 text-muted-foreground">
            Exemplo de público para retorno comercial — interessados sem contato
            há 15 dias, exceto clientes ativos.
          </p>
        </div>
      )}
      <div className="grid gap-3 xl:grid-cols-2">
        {data?.segments.map((item) => (
          <article
            key={item.id}
            className="grid min-w-0 gap-3 rounded-xl border p-4 text-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="break-words font-semibold">{item.name}</h3>
              <Link
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand-tint px-2 py-1 text-xs font-semibold text-brand-text"
                href={"/contacts?segment=" + item.id}
              >
                {item.total} {item.total === 1 ? "contato" : "contatos"}
                <ArrowRight size={13} />
              </Link>
            </div>
            <div className="space-y-1 break-words text-muted-foreground">
              {item.included.length > 0 && (
                <p>
                  {item.mode === "all" ? "Todas" : "Qualquer uma"} ·{" "}
                  {item.included.map(label).join(", ")}
                </p>
              )}
              {item.excluded.length > 0 && (
                <p>Exceto · {item.excluded.map(label).join(", ")}</p>
              )}
              {item.days > 0 && (
                <p>
                  Sem interação há pelo menos {item.days}{" "}
                  {item.days === 1 ? "dia" : "dias"}
                </p>
              )}
            </div>
            {data.manage && (
              <div className="flex gap-2 border-t pt-3">
                <Button size="sm" variant="outline" onClick={() => open(item)}>
                  <Pencil size={14} />
                  Editar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    report("");
                    ask(item);
                  }}
                >
                  <Archive size={14} />
                  Arquivar
                </Button>
              </div>
            )}
          </article>
        ))}
      </div>
      {draft && data && (
        <CrmDialog
          title={draft.id ? "Editar segmento" : "Novo segmento"}
          icon={Layers3}
          busy={busy}
          onClose={() => open()}
          footer={
            <>
              <Button disabled={busy} variant="outline" onClick={() => open()}>
                Cancelar
              </Button>
              <Button
                disabled={busy || !preview || !draft.name.trim()}
                onClick={() => run("save")}
              >
                Salvar segmento
              </Button>
            </>
          }
        >
          <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm">
            <label className="grid gap-1">
              Nome do segmento
              <input
                className={field}
                maxLength={72}
                placeholder="Interessados sem retorno"
                value={draft.name}
                onChange={(e) => edit({ ...draft, name: e.target.value })}
              />
            </label>
            <label className="grid gap-1">
              Incluir contatos que tenham
              <select
                className={field}
                value={draft.mode}
                onChange={(e) =>
                  open({
                    ...draft,
                    mode: e.target.value === "all" ? "all" : "any",
                  })
                }
              >
                <option value="all">Todas as etiquetas incluídas</option>
                <option value="any">Qualquer etiqueta incluída</option>
              </select>
            </label>
            <div className="max-h-60 overflow-y-auto rounded-xl border">
              <div className="sticky top-0 grid grid-cols-[1fr_4rem_4rem] bg-subtle p-2 text-center text-xs font-semibold">
                <span className="text-left">Etiqueta</span>
                <span>Incluir</span>
                <span>Excluir</span>
              </div>
              {data.labels.map((l) => (
                <div
                  key={l.id}
                  className="grid grid-cols-[minmax(0,1fr)_4rem_4rem] items-center border-t p-2"
                >
                  <span className="break-words">
                    {l.name}
                    <small className="block text-muted-foreground">
                      {l.category}
                    </small>
                  </span>
                  {(["included", "excluded"] as const).map((key) => (
                    <input
                      type="checkbox"
                      className="mx-auto h-4 w-4 accent-primary"
                      key={key}
                      aria-label={
                        (key === "included" ? "Incluir " : "Excluir ") + l.name
                      }
                      checked={draft[key].includes(l.id)}
                      onChange={(e) => {
                        const selected = {
                          ...draft,
                          included: draft.included.filter((id) => id !== l.id),
                          excluded: draft.excluded.filter((id) => id !== l.id),
                        };
                        if (e.target.checked) selected[key].push(l.id);
                        open(selected);
                      }}
                    />
                  ))}
                </div>
              ))}
              {!data.labels.length && (
                <p className="p-3">Nenhuma etiqueta disponível.</p>
              )}
            </div>
            {[...draft.included, ...draft.excluded].some(
              (id) => !data.labels.some((l) => l.id === id),
            ) && (
              <Button
                variant="outline"
                onClick={() =>
                  open({
                    ...draft,
                    included: draft.included.filter((id) =>
                      data.labels.some((l) => l.id === id),
                    ),
                    excluded: draft.excluded.filter((id) =>
                      data.labels.some((l) => l.id === id),
                    ),
                  })
                }
              >
                Remover etiquetas indisponíveis
              </Button>
            )}
            <label className="grid gap-1">
              Dias sem interação
              <input
                type="number"
                min={0}
                max={3650}
                className={field}
                value={draft.days || ""}
                placeholder="Sem limite"
                onChange={(e) =>
                  open({ ...draft, days: Number(e.target.value) })
                }
              />
              <small className="text-muted-foreground">
                Conta desde a última mensagem ou, se não houver, desde o
                cadastro. Zero desativa o filtro.
              </small>
            </label>
            <Button
              variant="outline"
              disabled={!segmentFilter.safeParse(draft).success}
              onClick={() => run("preview")}
            >
              Conferir público
            </Button>
            <div
              className="rounded-xl bg-brand-tint p-3 text-sm"
              aria-live="polite"
            >
              {preview ? (
                <>
                  <b>
                    {preview.total}{" "}
                    {preview.total === 1
                      ? "contato encontrado"
                      : "contatos encontrados"}
                  </b>
                  <p className="break-words">{preview.sample.join(" · ")}</p>
                  <small>
                    O envio ainda depende de autorização e das regras de
                    bloqueio.
                  </small>
                </>
              ) : (
                "Defina pelo menos um critério e confira o público antes de salvar."
              )}
            </div>
            {draft.id && (
              <small>
                As alterações também afetam os próximos envios que usam este
                segmento.
              </small>
            )}
            {alert}
          </fieldset>
        </CrmDialog>
      )}
      {archive && (
        <CrmDialog
          title="Arquivar segmento?"
          icon={Archive}
          confirmation="warning"
          busy={busy}
          onClose={() => open()}
          footer={
            <>
              <Button variant="outline" disabled={busy} onClick={() => open()}>
                Cancelar
              </Button>
              <Button disabled={busy} onClick={() => run("archive")}>
                Arquivar
              </Button>
            </>
          }
        >
          <p>
            Os contatos serão mantidos. Campanhas e retornos vinculados a “
            {archive.name}” deixarão de encontrar destinatários.
          </p>
          {alert}
        </CrmDialog>
      )}
    </section>
  );
}
