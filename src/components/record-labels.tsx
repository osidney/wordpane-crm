"use client";
import { useState, useEffect } from "react";
import { Tags, ChevronDown } from "lucide-react";
import { LabelChip } from "./contact-labels";
import type { Label } from "@/lib/contact-labels";
import { entities, type RecordKind } from "@/lib/record-labels";
import styles from "./record-labels.module.css";

type Data = {
  links: { id: string; label: string }[];
  labels: (Label & { allowed: boolean })[];
  edit: boolean;
  history: {
    name: string;
    author: string | null;
    at: string;
    added: boolean;
  }[];
};
type Props = { kind: RecordKind; id: string };
const endpoint = "/api/labels/records";
const change = "crm-record-labels";
const empty: Data = { links: [], labels: [], history: [], edit: false };
async function read(kind: RecordKind, ids: string[], detail = false) {
  const p = new URLSearchParams({ kind });
  for (const id of ids) p.append("id", id);
  if (detail) p.set("detail", "1");
  const r = await fetch(endpoint + "?" + p, { cache: "no-store" });
  if (!r.ok) throw new Error();
  return r.json() as Promise<Data>;
}
// Group sibling cards in a single request, without retaining data across views.
const batches = new Map<RecordKind, Map<string, ((value: Data) => void)[]>>();
function enqueue(kind: RecordKind, id: string) {
  return new Promise<Data>((resolve) => {
    let batch = batches.get(kind);
    if (!batch) {
      batch = new Map();
      batches.set(kind, batch);
      const pending = batch;
      queueMicrotask(async () => {
        batches.delete(kind);
        const ids = [...pending.keys()];
        while (ids.length) {
          const part = ids.splice(0, 40);
          const result = await read(kind, part).catch(() => empty);
          for (const key of part)
            for (const callback of pending.get(key)!) callback(result);
        }
      });
    }
    if (!batch.has(id)) batch.set(id, []);
    batch.get(id)!.push(resolve);
  });
}
export function useRecordLinks(
  kind: RecordKind,
  ids: string[],
  detail = false,
) {
  const key = JSON.stringify([kind, ids, detail]);
  const [snapshot, set] = useState<{
    key: string;
    data: Data;
    links: Map<string, string[]>;
  }>();
  useEffect(() => {
    const [, list] = JSON.parse(key) as [string, string[]];
    if (!list.length) return;
    let rev = 0;
    const refresh = async () => {
      const ticket = ++rev;
      const results = detail
        ? [await read(kind, list, true).catch(() => empty)]
        : [...new Set(await Promise.all(list.map((id) => enqueue(kind, id))))];
      if (ticket !== rev) return;
      const links = new Map<string, string[]>();
      for (const result of results)
        for (const { id, label } of result.links) {
          if (!links.has(id)) links.set(id, []);
          links.get(id)!.push(label);
        }
      set({ key, data: results.find(r=>r.labels.length>0) ?? results[0] ?? empty, links });
    };
    void refresh();
    window.addEventListener(change, refresh);
    window.addEventListener("crm-labels", refresh);
    return () => {
      rev++;
      window.removeEventListener(change, refresh);
      window.removeEventListener("crm-labels", refresh);
    };
  }, [key, kind, detail]);
  return snapshot?.key === key ? snapshot : undefined;
}
export function RecordBadges({
  kind,
  id,
  records,
}: { records: ReturnType<typeof useRecordLinks> } & Props) {
  const assigned = records?.links.get(id);
  if (!assigned?.length) return null;
  const labels = records!.data.labels.filter((l) => assigned.includes(l.id));
  if(!labels.length)return null;
  const title =
    "Etiquetas " +
    entities[kind] +
    " · " +
    labels.map((l) => l.name).join(", ");
  return (
    <span className={styles.badges} title={title} aria-label={title}>
      <Tags aria-hidden size={13} />
      {labels.slice(0, 2).map((l) => (
        <LabelChip compact key={l.id} label={l} />
      ))}
      {labels.length > 2 && "+" + (labels.length - 2)}
    </span>
  );
}
export function RecordChips(props: Props) {
  const records = useRecordLinks(props.kind, [props.id]);
  return <RecordBadges {...props} records={records} />;
}
export function RecordLabels({ kind, id, defaultOpen = false }: Props & { defaultOpen?: boolean }) {
  const [open, toggle] = useState(defaultOpen),
    [query, search] = useState(""),
    [busy, saving] = useState(false),
    [error, fail] = useState(false);
  const records = useRecordLinks(kind, [id], true);
  if (!records) return null;
  const { data, links } = records;
  if (!data.labels.length && !data.history.length) return null;
  const title = "Etiquetas " + entities[kind];
  const selected = links.get(id) ?? [];
  const visible = data.labels.filter((l) =>
    (l.name + " " + l.category)
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  const apply = async (labelId: string, add: boolean) => {
    saving(true);
    fail(false);
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id, labelId, add }),
      });
      if (!r.ok) throw new Error();
      window.dispatchEvent(new Event(change));
    } catch {
      fail(true);
    } finally {
      saving(false);
    }
  };
  return (
    <div className={styles.panel}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Tags size={15} aria-hidden />
        {title}
        <ChevronDown aria-hidden size={15} />
      </button>
      {!open && selected.length > 0 && (
        <div className={styles.chosen}>
          {data.labels
            .filter((l) => selected.includes(l.id))
            .map((l) => (
              <LabelChip key={l.id} label={l} />
            ))}
        </div>
      )}
      {open && (
        <>
          <p>As alterações valem apenas para este registro.</p>
          {data.labels.length > 5 && (
            <input
              aria-label={"Buscar etiquetas " + entities[kind]}
              placeholder="Buscar por nome ou categoria"
              value={query}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          )}
          <div className={styles.list}>
            {visible.map((l) => (
              <label key={l.id}>
                <input
                  type="checkbox"
                  disabled={!data.edit || !l.allowed || busy}
                  checked={selected.includes(l.id)}
                  onChange={(e) => void apply(l.id, e.target.checked)}
                />
                <LabelChip label={l} />
                <small>{l.allowed ? l.category : "Equipe restrita"}</small>
              </label>
            ))}
            {!visible.length && <p>Nenhuma etiqueta encontrada.</p>}
          </div>
          {error && (
            <p role="alert">Não foi possível salvar. Tente novamente.</p>
          )}
          {!!data.history.length && (
            <details>
              <summary>Histórico de etiquetas</summary>
              <div className={styles.list}>
                {data.history.map((h, i) => (
                  <p key={i}>
                    <strong>{h.author ?? "Equipe"}</strong>{" "}
                    {h.added ? "adicionou" : "removeu"} {h.name} ·{" "}
                    {new Date(h.at).toLocaleString("pt-BR")}
                  </p>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
