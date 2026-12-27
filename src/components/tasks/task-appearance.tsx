"use client";
import { useId, useState } from "react";
import { Palette, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  defaultAppearance,
  taskListColor,
  type TaskCardAppearance,
} from "@/lib/task-card-appearance";
import type { TaskList } from "./model";
import s from "./task-appearance.module.css";

const styles = [
  ["default", "Padrão"],
  ["stripe", "Faixa lateral"],
  ["tint", "Fundo suave"],
] as const;

export function TaskAppearance({
  value = defaultAppearance,
  onChange,
  lists,
  listId,
}: {
  value?: TaskCardAppearance;
  onChange: (value: TaskCardAppearance) => void;
  lists: TaskList[];
  listId: string;
}) {
  const group = useId();
  const [editing, setEditing] = useState(listId);
  const list = lists.find((item) => item.id === editing) ?? lists[0];
  const highlight = value.style !== "default";

  function updateColor(id: string, color?: string) {
    const listColors = { ...value.listColors };
    if (color) listColors[id] = color;
    else delete listColors[id];
    onChange({ ...value, listColors });
  }

  return (
    <fieldset className={s.section}>
      <legend><Palette size={16} aria-hidden />Aparência dos cards</legend>
      <p>Preferência pessoal para Lista e Kanban.</p>
      <div className={s.choices}>
        {styles.map(([style, label]) => (
          <label key={style} data-style={style}>
            <span className={s.sample} aria-hidden>
              <span /><span /><span />
            </span>
            <span className={s.caption}>
              <input type="radio" name={group} value={style} checked={style === value.style}
                onChange={() => onChange({ ...value, style })} />
              {label}
            </span>
          </label>
        ))}
      </div>
      {highlight && (
        <div className={s.source}>
          <label>
            Cor por
            <select value={value.source} onChange={(e) => onChange({
              ...value, source: e.target.value as TaskCardAppearance["source"],
            })}>
              <option value="priority">Prioridade</option>
              <option value="tag">Etiqueta</option>
              <option value="list">Lista</option>
            </select>
          </label>
          {value.source === "tag" && <p>A primeira etiqueta da tarefa define a cor.</p>}
          {value.source === "priority" && (
            <span className={s.levels}>
              <span>Alta</span><span>Média</span><span>Baixa</span>
            </span>
          )}
          {value.source === "list" && !list && <p>Crie uma lista para personalizar sua cor.</p>}
        </div>
      )}
      {highlight && value.source === "list" && list && (
        <div className={s.list}>
          <label>
            Personalizar lista
            <select value={list.id} onChange={(e) => setEditing(e.target.value)}>
              {lists.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <input type="color" aria-label={"Cor da lista " + list.name}
            title="Escolher cor da lista"
            key={list.id + taskListColor(list.id, value)}
            defaultValue={taskListColor(list.id, value)}
            ref={(input) => {
              if (!input) return;
              // O seletor nativo dispara vários eventos input enquanto a cor é ajustada.
              const commit = () => updateColor(list.id, input.value);
              input.addEventListener("change", commit);
              return () => input.removeEventListener("change", commit);
            }}
          />
          <Button type="button" variant="outline" size="sm"
            disabled={!value.listColors?.[list.id]}
            title="Voltar à cor automática desta lista"
            onClick={() => updateColor(list.id)}>
            <RotateCcw size={14} aria-hidden />Automática
          </Button>
        </div>
      )}
    </fieldset>
  );
}
