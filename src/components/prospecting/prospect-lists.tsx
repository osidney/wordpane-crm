"use client";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Tags,
  Search,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { ProspectExport } from "./prospect-export";
import { api, useData, Notice, when } from "./common";
import s from "./prospect-hub.module.css";

type SavedList = {
  id: string;
  name: string;
  total: number;
  qualified: number;
  contacts: number;
  archived: boolean;
  lastAt: string | null;
};
export type Catalog = {
  lists: SavedList[];
  labels: { id: string; name: string }[];
  commercial: boolean;
};
export const listUrl = "/api/prospecting/lists";
export function PickLabels({
  items,
  value,
  onChange,
}: {
  items: Catalog["labels"];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [q, query] = useState("");
  return (
    <div className={s.stack}>
      {items.length > 10 && (
        <input
          value={q}
          placeholder="Buscar etiqueta"
          aria-label="Buscar etiqueta"
          onChange={(e) => query(e.target.value)}
        />
      )}
      <div className={s.pills}>
        {items
          .filter((i) => i.name.toLowerCase().includes(q.toLowerCase()))
          .map((l) => (
            <button
              type="button"
              key={l.id}
              aria-pressed={value.includes(l.id)}
              disabled={!value.includes(l.id) && value.length === 12}
              onClick={() =>
                onChange(
                  value.includes(l.id)
                    ? value.filter((a) => a !== l.id)
                    : [...value, l.id],
                )
              }
            >
              {l.name}
            </button>
          ))}
      </div>
    </div>
  );
}
export function Organize({
  ids,
  current,
  onClose,
  onDone,
}: {
  ids: string[];
  current: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { data, error } = useData<Catalog>(listUrl);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [dest, setDest] = useState(""),
    [name, setName] = useState(""),
    [labels, select] = useState<string[]>([]),
    [op, setOp] = useState("list");
  const active =
    data?.lists.filter((l) => !l.archived && l.id !== current) ?? [];
  const create = op === "list" && (!active.length || dest === "new");
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      await api(
        listUrl,
        op === "labels"
          ? { op, ids, labels }
          : create
            ? { op: "create", ids, name }
            : {
                op: "list",
                ids,
                id: op === "remove" ? current : dest,
                remove: op === "remove",
              },
      );
      onDone();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <CrmDialog
      title="Organizar seleção"
      description={ids.length + " empresa(s) selecionada(s)"}
      icon={FolderOpen}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button
            onClick={save}
            disabled={
              busy ||
              !!error ||
              !data ||
              (op === "labels"
                ? !labels.length
                : op === "remove"
                  ? !current
                  : create
                    ? !name.trim()
                    : !dest)
            }
          >
            {op === "remove" ? "Retirar da lista" : "Aplicar à seleção"}
          </Button>
        </>
      }
    >
      <div className={s.form}>
        <Notice error message={message || error} />
        <label>
          Ação
          <select value={op} onChange={(e) => setOp(e.target.value)}>
            <option value="list">Adicionar a uma lista</option>
            {!!data?.labels.length && (
              <option value="labels">Aplicar etiquetas de prospecção</option>
            )}
            {current && <option value="remove">Retirar da lista atual</option>}
          </select>
        </label>
        {op === "remove" ? (
          <p>As empresas continuam salvas em Prospecção e nas outras listas.</p>
        ) : op === "labels" ? (
          <PickLabels
            items={data?.labels ?? []}
            value={labels}
            onChange={select}
          />
        ) : (
          <>
            {!!active.length && (
              <label>
                Lista
                <select value={dest} onChange={(e) => setDest(e.target.value)}>
                  <option value="">Escolha uma lista</option>
                  {active.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                  <option value="new">+ Criar lista</option>
                </select>
              </label>
            )}
            {create && (
              <label>
                Nome da nova lista
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  placeholder="Ex. Clínicas de Porto Alegre"
                />
              </label>
            )}
          </>
        )}
      </div>
    </CrmDialog>
  );
}
export function ProspectLists({
  onOpen,
  onSearch,
  write,
  canExport,
  refresh,
  version,
}: {
  onOpen: (id: string) => void;
  onSearch: () => void;
  write: boolean;
  canExport: boolean;
  version: number;
  refresh: () => void;
}) {
  const { data, error } = useData<Catalog>(listUrl, version);
  const [edit, setEdit] = useState<{
      id?: string;
      name: string;
      archive?: boolean;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [failure, fail] = useState(""),
    [q, query] = useState(""),
    [archive, toggle] = useState(false);
  const lists =
    data?.lists.filter(
      (l) =>
        l.archived === archive &&
        l.name.toLowerCase().includes(q.toLowerCase()),
    ) ?? [];
  async function save() {
    if (!edit) return;
    setBusy(true);
    fail("");
    try {
      await api(
        listUrl,
        edit.archive !== undefined
          ? { op: "archive", id: edit.id, archived: edit.archive }
          : { op: edit.id ? "rename" : "create", id: edit.id, name: edit.name },
      );
      toggle(edit.archive === true);
      query("");
      setEdit(null);
      refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const create = () => {
    fail("");
    setEdit({ name: "" });
  };
  return (
    <section className={s.hub}>
      <div className={s.head}>
        <div>
          <h2>Listas de prospecção</h2>
          <p>
            Separe empresas por mercado, região ou oferta. A mesma ficha pode
            participar de várias listas.
          </p>
        </div>
        {write && (
          <Button onClick={create}>
            <Plus size={16} />
            Nova lista
          </Button>
        )}
      </div>
      <div className={s.panel}>
        <div className={s.head}>
          <div className={s.switch}>
            {[false, true].map((a) => (
              <button
                type="button"
                key={String(a)}
                onClick={() => toggle(a)}
                aria-pressed={archive === a}
              >
                {a ? "Arquivadas" : "Ativas"}{" "}
                <span>
                  {data?.lists.filter((l) => l.archived === a).length ?? 0}
                </span>
              </button>
            ))}
          </div>
          <div className={s.lookup}>
            <Search size={16} />
            <input
              aria-label="Pesquisar listas"
              placeholder="Pesquisar listas"
              value={q}
              onChange={(e) => query(e.target.value)}
            />
          </div>
        </div>
        <Notice error message={error} />
        {!error && !data && <p>Carregando listas…</p>}
        {lists.map((l) => (
          <div className={s.listRow} key={l.id}>
            <button
              className={s.entry}
              disabled={archive}
              onClick={() => onOpen(l.id)}
            >
              <span className={s.tile}>
                <FolderOpen size={20} />
              </span>
              <span>
                <strong>{l.name}</strong>
                <small>
                  {l.lastAt
                    ? "Última inclusão em " + when(l.lastAt)
                    : "Aguardando empresas"}
                </small>
              </span>
            </button>
            <div className={s.figures}>
              <span>
                <b>{l.total}</b>Empresas
              </span>
              <span>
                <b>{l.qualified}</b>Qualificadas
              </span>
              <span>
                <b>{l.contacts}</b>Com contato
              </span>
            </div>
            <div className={s.buttons}>
              {write && (
                <>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={"Renomear " + l.name}
                    title="Renomear"
                    onClick={() => {
                      fail("");
                      setEdit({ id: l.id, name: l.name });
                    }}
                  >
                    <Pencil size={15} />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={(archive ? "Restaurar " : "Arquivar ") + l.name}
                    title={archive ? "Restaurar" : "Arquivar"}
                    onClick={() => {
                      fail("");
                      setEdit({ id: l.id, name: l.name, archive: !archive });
                    }}
                  >
                    {archive ? (
                      <ArchiveRestore size={16} />
                    ) : (
                      <Archive size={16} />
                    )}
                  </Button>
                </>
              )}
              {!archive && !!l.total && canExport && (
                <ProspectExport listId={l.id} />
              )}
              {!archive && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onOpen(l.id)}
                >
                  Abrir <ChevronRight size={15} />
                </Button>
              )}
            </div>
          </div>
        ))}
        {data && !lists.length && (
          <div className={s.empty}>
            <FolderPlus size={28} />
            <h3>
              {q
                ? "Nenhuma lista encontrada"
                : archive
                  ? "Nenhuma lista arquivada"
                  : "Crie sua primeira lista"}
            </h3>
            <p>
              {q
                ? "Experimente outro nome."
                : archive
                  ? "As listas arquivadas ficam disponíveis para restauração."
                  : "Você também pode selecionar empresas já salvas ou escolher um destino na próxima extração."}
            </p>
            {!archive && !q && write && (
              <Button variant="outline" onClick={onSearch}>
                Abrir extrator
              </Button>
            )}
          </div>
        )}
      </div>
      <aside className={s.hint}>
        <Tags size={17} />
        Use listas para organizar a pesquisa e etiquetas para classificar cada
        empresa. Nenhuma dessas ações envia mensagens.
      </aside>
      {edit && (
        <CrmDialog
          title={
            edit.archive !== undefined
              ? edit.archive
                ? "Arquivar lista"
                : "Restaurar lista"
              : edit.id
                ? "Renomear lista"
                : "Nova lista"
          }
          icon={FolderOpen}
          onClose={() => setEdit(null)}
          busy={busy}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setEdit(null)}
              >
                Cancelar
              </Button>
              <Button disabled={busy || !edit.name.trim()} onClick={save}>
                {edit.archive !== undefined
                  ? edit.archive
                    ? "Arquivar"
                    : "Restaurar"
                  : edit.id
                    ? "Salvar"
                    : "Criar lista"}
              </Button>
            </>
          }
        >
          <div className={s.form}>
            <Notice error message={failure} />
            {edit.archive !== undefined ? (
              <p>
                <strong>{edit.name}</strong>
                {edit.archive
                  ? " sairá das listas ativas. As empresas serão preservadas. Revise as extrações recorrentes que usam essa lista."
                  : " voltará às listas ativas."}
              </p>
            ) : (
              <label>
                Nome da lista
                <input
                  data-dialog-autofocus
                  maxLength={100}
                  placeholder="Ex. Comércio local · Serra Gaúcha"
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </label>
            )}
          </div>
        </CrmDialog>
      )}
    </section>
  );
}
