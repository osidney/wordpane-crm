"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Task } from "./model";
import { TaskTag } from "./task-metadata";
import form from "./tasks.module.css";
import s from "./task-tag-picker.module.css";

type Tag = NonNullable<Task["tags"]>[number];
type TaggedTask = Pick<Task, "tags" | "updatedAt">;
const maxTags = 20;
const batchSize = 8;

function key(name: string) {
  return name.trim().replace(/\s+/g, " ").normalize().toLocaleLowerCase("pt-BR");
}

function searchKey(name: string) {
  return key(name).normalize("NFD").replace(/\p{M}/gu, "");
}

// O mesmo nome pode ter cores diferentes em tarefas antigas. Priorize o uso mais recente.
export function taskTagCatalog(tasks: TaggedTask[]) {
  const catalog = new Map<string, Tag>();
  const recent = tasks.filter((t) => t.tags?.length)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const task of recent) {
    for (const tag of task.tags ?? []) {
      const id = key(tag.name);
      if (id && !catalog.has(id)) catalog.set(id, tag);
    }
  }
  return catalog;
}

export function taskTagOptions(catalog: Map<string, Tag>, tags: Tag[], name: string, color: string) {
  const selected = new Set(tags.map((tag) => key(tag.name)));
  const id = key(name);
  const search = searchKey(name);
  const duplicate = selected.has(id);
  const existing = catalog.get(id);
  const full = tags.length >= maxTags;
  const suggestions = full ? [] : [...catalog.values()].filter(
    (tag) => !selected.has(key(tag.name)) && searchKey(tag.name).includes(search),
  );
  const candidate = !id || duplicate || full ? null : existing ?? { name: name.trim(), color };
  return { candidate, duplicate, existing, full, suggestions };
}

export function TaskTagPicker({
  tags, tasks, loading, failed, onChange,
}: {
  tags: Tag[];
  tasks: TaggedTask[];
  loading: boolean;
  failed: boolean;
  onChange: (tags: Tag[]) => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#008751");
  const [limit, setLimit] = useState(batchSize);
  const catalog = useMemo(() => taskTagCatalog(tasks), [tasks]);
  const { candidate, duplicate, existing, full, suggestions } = taskTagOptions(catalog, tags, name, color);

  function search(value: string) {
    setName(value);
    setLimit(batchSize);
  }

  function add(tag: Tag | null) {
    if (!tag || loading || full) return;
    onChange([...tags, tag]);
    search("");
  }

  return (
    <div className={s.picker}>
      <div className={form.tagEntry}>
        <label>
          Nova etiqueta
          <input
            placeholder="Buscar ou criar"
            maxLength={40}
            autoComplete="off"
            value={name}
            disabled={full}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              add(candidate);
            }}
          />
        </label>
        <input
          aria-label="Cor da etiqueta"
          type="color"
          disabled={full || !!existing || duplicate}
          value={existing?.color ?? color}
          onChange={(e) => setColor(e.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          type="button"
          disabled={loading || !candidate}
          onClick={() => add(candidate)}
        >
          Adicionar
        </Button>
      </div>
      {tags.length > 0 && (
        <div className={s.chips} role="group" aria-label="Etiquetas nesta tarefa">
          {tags.map((tag, i) => (
            <TaskTag
              key={i}
              tag={tag}
              onRemove={() => onChange(tags.filter((_, index) => index !== i))}
            />
          ))}
        </div>
      )}
      <small role="status">
        {full ? "Limite de 20 etiquetas por tarefa."
          : duplicate ? "Esta etiqueta já está na tarefa."
          : loading ? "Buscando etiquetas…"
          : failed ? "Não foi possível buscar etiquetas. Você pode criar uma nova."
          : suggestions.length ? "Reaproveitar etiquetas"
          : name.trim() ? "Escolha uma cor para a nova etiqueta."
          : null}
      </small>
      {suggestions.length > 0 && (
        <div className={s.chips} role="group" aria-label="Etiquetas disponíveis">
          {suggestions.slice(0, limit).map((tag) => (
            <button
              type="button"
              className={s.suggestion}
              key={tag.name}
              aria-label={"Usar etiqueta " + tag.name}
              onClick={() => add(tag)}
            >
              <TaskTag tag={tag} />
            </button>
          ))}
          {suggestions.length > limit && (
            <button type="button" className={s.more} onClick={() => setLimit(limit + batchSize)}>
              Ver mais ({suggestions.length - limit})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
