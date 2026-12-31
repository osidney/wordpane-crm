"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, Clock3, Copy, Globe, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { isValidTimeZone, LIMITS } from "@/lib/time/slots";
import { AgendaPanel } from "./agenda-panel";
import { orderedRanges, suggestRange } from "./agenda-ranges";
import { DAYS, type AgendaSettings, type DayKey, type Interval, type WeeklyHours } from "./agenda-settings-model";
import styles from "./agenda-hours.module.css";

type Day = (typeof DAYS)[number];
type Props = { settings: AgendaSettings; patch: (next: Partial<AgendaSettings>) => void };
type Rule = { key: keyof typeof LIMITS; label: string; options: number[]; unit: string; zero?: string };

const rules: Rule[] = [
  { key: "slotMinutes", label: "Duração da reunião", options: [10, 15, 20, 30, 45, 60, 90, 120], unit: "minuto" },
  { key: "bufferMinutes", label: "Intervalo entre reuniões", options: [0, 5, 10, 15, 20, 30, 45, 60], unit: "minuto", zero: "Sem intervalo" },
  { key: "minNoticeHours", label: "Antecedência mínima", options: [0, 1, 2, 4, 8, 12, 24, 48, 72], unit: "hora", zero: "Sem antecedência" },
  { key: "maxDaysAhead", label: "Agenda aberta por", options: [1, 3, 7, 14, 21, 30, 45, 60], unit: "dia" },
];

const zones = new Map([
  ["America/Sao_Paulo", "Brasília"],
  ["America/Manaus", "Manaus"],
  ["America/Rio_Branco", "Rio Branco"],
  ["America/Noronha", "Fernando de Noronha"],
  ["UTC", "UTC"],
]);

function ZonePicker({ settings: { timezone }, patch, custom }: Props & { custom: () => void }) {
  const place = zones.get(timezone) ?? timezone.split("/").at(-1)?.replaceAll("_", " ");
  const offset = isValidTimeZone(timezone) && timezone !== "UTC"
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, timeZoneName: "shortOffset" })
      .formatToParts().find(p => p.type === "timeZoneName")?.value.replace("GMT", "UTC")
    : null;
  return (
    <label className={styles.zone} title={timezone}>
      <Globe size={14} aria-hidden />
      <span>{place}</span>
      {offset && <span className={styles.offset}>· {offset}</span>}
      <ChevronDown size={14} aria-hidden />
      <select aria-label="Fuso horário" value={timezone}
        onChange={e => e.target.value === "custom" ? custom() : patch({ timezone: e.target.value })}>
        {Array.from(zones, ([value, label]) => <option key={value} value={value}>{label}</option>)}
        {!zones.has(timezone) && <option value={timezone}>{timezone}</option>}
        <option value="custom">Outro fuso horário…</option>
      </select>
    </label>
  );
}

function CustomRule({ settings, patch, rule, close }: Props & { rule: Rule | "zone"; close: () => void }) {
  const id = useId();
  const [value, setValue] = useState(String(rule === "zone" ? settings.timezone : settings[rule.key]));
  const bounds = rule === "zone" ? null : LIMITS[rule.key];
  const valid = bounds
    ? value !== "" && Number.isInteger(Number(value)) && Number(value) >= bounds.min && Number(value) <= bounds.max
    : !!value.trim() && isValidTimeZone(value.trim());
  function apply() {
    if (!valid) return;
    patch(rule === "zone" ? { timezone: value.trim() } : { [rule.key]: Number(value) });
    close();
  }
  return (
    <CrmDialog compact icon={rule === "zone" ? Globe : SlidersHorizontal} onClose={close}
      title={rule === "zone" ? "Fuso horário" : rule.label}
      footer={<DialogButtons close={close} apply={apply} disabled={!valid} />}>
      <label className={styles.field}>
        {rule === "zone" ? "Cidade ou região (IANA)" : "Valor em " + rule.unit + "s"}
        <Input data-dialog-autofocus type={bounds ? "number" : "text"} list={bounds ? undefined : id}
          min={bounds?.min} max={bounds?.max} value={value} onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); apply(); } }} />
      </label>
      {!bounds && <datalist id={id}>
        {Intl.supportedValuesOf?.("timeZone").map(tz => <option key={tz} value={tz} />)}
      </datalist>}
      <p className={valid ? "mt-2 text-xs text-text-2" : "mt-2 text-xs text-danger-text"}>
        {bounds ? "Informe um número inteiro de " + bounds.min + " a " + bounds.max + "."
          : "Use um fuso válido, como America/Recife ou Europe/Lisbon."}
      </p>
    </CrmDialog>
  );
}

function DialogButtons({ close, apply, disabled, label = "Aplicar" }: {
  close: () => void; apply: () => void; disabled: boolean; label?: string;
}) {
  return <>
    <Button type="button" variant="outline" onClick={close}>Cancelar</Button>
    <Button type="button" disabled={disabled} onClick={apply}>{label}</Button>
  </>;
}

type Edit = { day: Day; action: "edit" | "add" | "copy"; position?: number };

function PeriodsDialog({ edit, hours, apply, close }: {
  edit: Edit; hours: WeeklyHours; apply: (days: DayKey[], periods: Interval[]) => void; close: () => void;
}) {
  const { day, action, position } = edit;
  const copying = action === "copy";
  const targets = DAYS.filter(d => d.key !== day.key);
  const [chosen, setChosen] = useState(() => targets.filter(d => hours[d.key]?.length).map(d => d.key));
  const [ranges, setRanges] = useState(() => {
    const current = hours[day.key] ?? [];
    return action === "add" ? [...current, suggestRange(current)] : current;
  });
  const result = orderedRanges(ranges);
  const name = day.label.toLocaleLowerCase("pt-BR");
  const title = (copying ? "Copiar horários de " : "Horários de ") + name;
  const disabled = !result.ranges || (copying && !chosen.length);
  const submit = () => {
    if (result.ranges && !disabled) apply(copying ? chosen : [day.key], result.ranges);
  };

  return (
    <CrmDialog compact icon={copying ? Copy : Clock3} title={title} onClose={close}
      footer={<DialogButtons close={close} apply={submit} disabled={disabled}
        label={copying ? "Copiar horários" : ranges.length ? "Aplicar" : "Fechar dia"} />}>
      {copying ? (
        <>
          <p className="text-sm font-semibold">{ranges.map(r => r.start + " – " + r.end).join(" · ")}</p>
          <div className={styles.targets}>
            {targets.map(({ key, label }, i) => (
              <label key={key}>
                <input type="checkbox" data-dialog-autofocus={i === 0 || undefined}
                  checked={chosen.includes(key)} onChange={e => setChosen(e.target.checked
                    ? [...chosen, key] : chosen.filter(k => k !== key))} />
                {label}
              </label>
            ))}
          </div>
          <p className="text-xs text-text-2">Os dias selecionados ficarão ativos e seus horários serão substituídos pelos de {name}.</p>
        </>
      ) : (
        <>
          {ranges.map((range, i) => (
            <div className={styles.range} key={i}>
              <Input type="time" value={range.start} aria-label={"Início do período " + (i + 1)}
                data-dialog-autofocus={i === (position ?? ranges.length - 1) || undefined}
                onChange={e => setRanges(ranges.map((r, n) => n === i ? { ...r, start: e.target.value } : r))} />
              <span>até</span>
              <Input type="time" value={range.end} aria-label={"Fim do período " + (i + 1)}
                onChange={e => setRanges(ranges.map((r, n) => n === i ? { ...r, end: e.target.value } : r))} />
              <Button type="button" size="icon" variant="ghost" aria-label={"Excluir período " + (i + 1)}
                onClick={() => setRanges(ranges.filter((_, n) => n !== i))}>
                <Trash2 size={16} aria-hidden />
              </Button>
            </div>
          ))}
          {!ranges.length && <p className="text-sm text-text-2">Sem períodos, este dia ficará fechado.</p>}
          <Button type="button" variant="ghost" size="sm" className="mt-2 text-brand-text"
            onClick={() => setRanges([...ranges, suggestRange(ranges)])}>
            <Plus size={15} aria-hidden /> Adicionar período
          </Button>
        </>
      )}
      {result.error && <p role="alert" className="mt-3 text-xs text-danger-text">{result.error}</p>}
    </CrmDialog>
  );
}

export function AgendaHours({ settings, patch }: Props) {
  const { weeklyHours } = settings;
  const previous = useRef<WeeklyHours>({});
  const [edit, setEdit] = useState<Edit | null>(null);
  const [custom, setCustom] = useState<Rule | "zone" | null>(null);

  function updateDays(days: DayKey[], periods: Interval[]) {
    const next = { ...weeklyHours };
    for (const day of days) {
      if (periods.length) {
        delete previous.current[day];
        next[day] = periods.map(r => ({ ...r }));
      } else delete next[day];
    }
    patch({ weeklyHours: next });
    setEdit(null);
  }

  function toggle(day: DayKey, active: boolean) {
    if (!active) previous.current[day] = weeklyHours[day];
    updateDays([day], active ? previous.current[day] ?? [suggestRange([])] : []);
  }

  return (
    <>
      <AgendaPanel icon={Clock3} title="Horários de atendimento"
        action={<ZonePicker settings={settings} patch={patch} custom={() => setCustom("zone")} />}>
        <div className={styles.week}>
          {DAYS.map(day => {
            const periods = weeklyHours[day.key] ?? [];
            const open = periods.length > 0;
            const name = day.label.toLocaleLowerCase("pt-BR");
            return (
              <div key={day.key} className={styles.day} data-closed={!open}>
                <div className={styles.dayName}>
                  <Switch size="sm" label={day.label} checked={open} onCheckedChange={active => toggle(day.key, active)} />
                  {day.label.replace("-feira", "")}
                </div>
                <div className={styles.shifts}>
                  {!open && <span className={styles.closed}>Fechado</span>}
                  {periods.map(({ start, end }, i) => (
                    <button key={i} type="button" className={styles.shift}
                      aria-label={"Editar " + name + " das " + start + " às " + end}
                      onClick={() => setEdit({ day, action: "edit", position: i })}>
                      {start} <span>–</span> {end}
                    </button>
                  ))}
                </div>
                {open && <div className={styles.actions}>
                  <button type="button" aria-label={"Adicionar período em " + name} title="Adicionar período"
                    onClick={() => setEdit({ day, action: "add" })}><Plus size={16} aria-hidden /></button>
                  <button type="button" aria-label={"Copiar horários de " + name} title="Copiar para outros dias"
                    onClick={() => setEdit({ day, action: "copy" })}><Copy size={15} aria-hidden /></button>
                </div>}
              </div>
            );
          })}
        </div>
      </AgendaPanel>
      <AgendaPanel icon={SlidersHorizontal} title="Regras de disponibilidade">
        <div className={styles.rules}>
          {rules.map(rule => {
            const value = settings[rule.key];
            const options = Array.from(new Set([...rule.options, value])).sort((a, b) => a - b);
            return (
              <label key={rule.key} className={styles.field}>
                {rule.label}
                <span>
                  <select value={value} onChange={e => e.target.value === "custom"
                    ? setCustom(rule) : patch({ [rule.key]: Number(e.target.value) })}>
                    {options.map(v => <option key={v} value={v}>
                      {v === 0 ? rule.zero : v + " " + rule.unit + (v === 1 ? "" : "s")}
                    </option>)}
                    <option value="custom">Personalizar…</option>
                  </select>
                  <ChevronDown size={15} aria-hidden />
                </span>
              </label>
            );
          })}
        </div>
      </AgendaPanel>
      {edit && <PeriodsDialog edit={edit} hours={weeklyHours} apply={updateDays} close={() => setEdit(null)} />}
      {custom && <CustomRule rule={custom} settings={settings} patch={patch} close={() => setCustom(null)} />}
    </>
  );
}
