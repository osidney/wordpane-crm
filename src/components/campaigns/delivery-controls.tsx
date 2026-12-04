import type { Spec } from "@/lib/wa-campaign";

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const businessHours = { days: [1, 2, 3, 4, 5], start: "10:00", end: "16:00" };
type Rules = NonNullable<Spec["deliveryRules"]>;

export function DeliveryControls({ value = {}, change }: { value?: Rules; change: (rules: Rules) => void }) {
  const window = value.window;
  return (
    <section aria-label="Limites e janela de envio" className="space-y-4 rounded-2xl border border-[var(--border)] p-4">
      <h3>Limites e janela de envio</h3>
      <div className="campaign-fields">
        <label>Intervalo entre mensagens (segundos)
          <input type="number" min={0} max={86400} value={value.delaySeconds ?? ""} placeholder="Sem intervalo adicional"
            onChange={e => change({ ...value, delaySeconds: e.target.value ? Number(e.target.value) : undefined })} />
        </label>
        <label>Limite diário de envios
          <input type="number" min={1} max={1000000} value={value.dailyLimit ?? ""} placeholder="Sem limite diário"
            onChange={e => change({ ...value, dailyLimit: e.target.value ? Number(e.target.value) : undefined })} />
        </label>
      </div>
      <label className="campaign-check">
        <input type="checkbox" checked={!!window}
          onChange={e => change({ ...value, window: e.target.checked ? businessHours : undefined })} />
        Restringir os dias e horários de envio
      </label>
      {window && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Dias de envio">
            {weekdays.map((day, i) => {
              const n = i + 1;
              const active = window.days.includes(n);
              return <button key={day} type="button" aria-pressed={active}
                className={`rounded-full border px-3 py-1.5 text-sm ${active ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]" : "border-[var(--border)]"}`}
                onClick={() => change({ ...value, window: { ...window, days: active ? window.days.filter(d => d !== n) : [...window.days, n].sort() } })}>{day}</button>;
            })}
          </div>
          <div className="campaign-fields">
            <label>Das<input type="time" value={window.start} onChange={e => change({ ...value, window: { ...window, start: e.target.value } })} /></label>
            <label>Até<input type="time" value={window.end} onChange={e => change({ ...value, window: { ...window, end: e.target.value } })} /></label>
          </div>
        </div>
      )}
      <p className="text-sm text-text-2">Os horários e o limite diário seguem o horário de Brasília. Ao atingir um limite, a fila aguarda o próximo horário permitido. Mensagens de retorno também contam.</p>
    </section>
  );
}
