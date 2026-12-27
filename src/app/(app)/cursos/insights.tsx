"use client";
import { useEffect, useState } from "react";
import {
  AlarmClock,
  Target,
  ChartNoAxesCombined,
  Download,
  Sparkles,
  NotebookTabs,
} from "lucide-react";
import { askCrm } from "@/components/ui/ask-crm";
import { Button } from "@/components/ui/button";
import { Panel, stack, row, muted, field } from "./shared";
import type { insights } from "@/server/academy/insights";
type Report = Awaited<ReturnType<typeof insights>>;
const url = "/api/academy/insights";
const columns = [
  "Curso",
  "Aula",
  "Iniciadas",
  "Concluídas",
  "Inativas",
  "Minutos",
  "Dúvidas",
];
function cells(l: Report["lessons"][number]) {
  return [
    l.course,
    l.lesson,
    l.started,
    l.done,
    l.inactive,
    Math.round(l.seconds / 60),
    l.questions,
  ];
}
function download(report: Report) {
  const csv = [columns, ...report.lessons.map(cells)]
    .map((line) =>
      line
        .map(
          (v) =>
            '"' +
            String(v)
              .replace(/^\s*[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(";"),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "aprendizagem.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const toggles = {
  reminders: "Enviar lembretes de início e retomada",
  news: "Avisar por e-mail quando houver novas aulas",
  support:
    "Criar tarefa de acompanhamento para mim após duas tentativas sem aprovação",
};
export function Insights({ canSend, onSaved }: { canSend: boolean; onSaved: () => void }) {
  const [report, set] = useState<Report>(),
    [message, msg] = useState(""),
    [answer, show] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fetch(url, { signal: c.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        set(await r.json());
      })
      .catch(() => {
        if (!c.signal.aborted) msg("Não foi possível carregar o relatório.");
      });
    return () => c.abort();
  }, []);
  async function submit(action: "save" | "analyse") {
    if (!report || busy) return;
    if (
      action === "save" &&
      (report.rules.reminders || report.rules.news) &&
      !(await askCrm({
        title: "Ativar avisos aos alunos?",
        message:
          "As regras também valem para matrículas anteriores com acesso vigente. " +
          (report.rules.reminders ? "Lembretes por " +
            (report.rules.channel === "whatsapp" ? "WhatsApp" : "e-mail") +
            " com até " + report.rules.limit + " tentativa(s) por período de inatividade em cada curso. " : "") +
          (report.rules.news ? "Novas aulas geram avisos por e-mail." : ""),
        confirmLabel: "Salvar regras",
        tone: "warning",
      }))
    )
      return;
    wait(true);
    msg("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...report.rules }),
      });
      const d = await r.json();
      if (!r.ok) {
        msg(d.error?.message || "Ação indisponível.");
        return;
      }
      if (action === "analyse") show(d.answer);
      else {
        set(d);
        onSaved();
        msg("Regras salvas.");
      }
    } catch {
      msg("Falha na conexão. Tente novamente.");
    } finally {
      wait(false);
    }
  }
  if (!report)
    return <p role="status">{message || "Carregando indicadores…"}</p>;
  const max = Math.max(1, ...report.weeks.map((x) => x.total));
  const { rules } = report;
  const update = (values: Partial<Report["rules"]>) => set({ ...report, rules: { ...rules, ...values } });
  function numberField(key: "startDays" | "idleDays" | "weeklyGoal" | "repeatDays" | "limit", label: string, max: number) {
    return <label className="text-sm font-semibold">
      {label}
      <input type="number" required min={1} max={max} step={1}
        className={field} value={rules[key] || ""}
        onChange={(e) => update({ [key]: Number(e.target.value) })} />
    </label>;
  }
  return (
    <div className={stack}>
      <Panel
        title="Aprendizagem"
        icon={ChartNoAxesCombined}
        action={
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => submit("analyse")}
          >
            <Sparkles size={16} />
            Analisar com IA
          </Button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            [
              "Tempo de reprodução",
              Math.round(
                report.lessons.reduce((n, l) => n + l.seconds, 0) / 60,
              ) + " min",
            ],
            [
              "Nota média",
              report.score == null ? "Sem notas" : report.score + "/100",
            ],
            ["Tentativas aprovadas", report.passed + " de " + report.attempts],
            [
              "Receita de planos com cursos",
              report.revenue === null
                ? "Restrita"
                : (report.revenue / 100).toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  }),
            ],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-subtle p-4">
              <span className={muted}>{k}</span>
              <strong className="mt-1 block text-xl">{v}</strong>
            </div>
          ))}
        </div>
        <p className={muted}>
          Tempo estimado nos players compatíveis. Receita considera os
          pagamentos confirmados dos planos com oferta, inclusive os demais
          serviços do pacote.
        </p>
        {answer && (
          <p className="whitespace-pre-wrap rounded-xl bg-brand-tint p-4">
            {answer}
          </p>
        )}
        <strong>Matrículas individuais por semana</strong>
        <div className="grid grid-cols-4 items-end gap-2 sm:grid-cols-8">
          {report.weeks.map((w) => (
            <div key={w.day} className="text-center text-xs">
              <strong>{w.total}</strong>
              <div
                className="mx-auto my-1 max-w-16 rounded-t bg-primary"
                style={{ height: Math.max(2, (w.total * 72) / max) }}
              />
              {w.day}
            </div>
          ))}
        </div>
        <p className={muted}>
          Regras individuais vigentes ou futuras e expiradas ainda cadastradas.
          Registros anteriores à atualização entram na semana da migração.
        </p>
      </Panel>
      <Panel title="Metas e retomada" icon={Target}
        action={<span className="wp-count">{report.returned} de {report.contacted} voltaram após o lembrete</span>}>
        <form onSubmit={(e) => { e.preventDefault(); void submit("save"); }}>
          <fieldset disabled={busy} className={stack}>
            <div className="grid items-start gap-4 rounded-xl bg-subtle p-4 md:grid-cols-2">
              <div className={stack}>
                {numberField("weeklyGoal", "Meta semanal padrão em aulas", 30)}
                <p className={muted}>
                  Cada aluno pode ajustar sua meta no portal. A semana começa na segunda-feira, no horário de Brasília.
                </p>
              </div>
              <div className={stack}>
                {numberField("idleDays", "Dias sem avanço para sugerir retomada", 90)}
                <p className={muted}>
                  A visão geral destaca alunos com esse tempo sem atividade, mesmo com os lembretes desligados.
                </p>
              </div>
            </div>
            <h3 className="flex items-center gap-2 font-bold"><AlarmClock size={17} /> Automações de aprendizagem</h3>
            <label className="flex items-center gap-3 font-semibold">
              <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={rules.reminders}
                onChange={(e) => update({ reminders: e.target.checked })} />
              {toggles.reminders}
            </label>
            {rules.reminders && (
              <div className="space-y-3 rounded-xl border p-4">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {numberField("startDays", "Dias sem iniciar", 90)}
                  <label className="text-sm font-semibold">
                    Canal
                    <select className={field} value={rules.channel}
                      onChange={(e) => update({ channel: e.target.value as Report["rules"]["channel"] })}>
                      <option value="email">E-mail</option>
                      <option value="whatsapp" disabled={!canSend}>WhatsApp</option>
                    </select>
                  </label>
                  {numberField("limit", "Máximo de tentativas", 5)}
                  {rules.limit > 1 && numberField("repeatDays", "Intervalo em dias", 30)}
                </div>
                <p className={muted}>O primeiro aviso usa a data de liberação individual. A retomada considera a última atividade em aulas de cada curso. O limite vale por período sem atividade.</p>
                <p className="rounded-lg bg-brand-tint p-3 text-brand-text">
                  {rules.channel === "whatsapp"
                    ? canSend ? "Somente com autorização no portal e conversa individual de WhatsApp recebida nas últimas 24 horas. Sem envio alternativo por e-mail."
                      : "Você precisa de permissão para enviar pelo WhatsApp. Escolha e-mail ou desative os lembretes."
                    : "O envio usa o e-mail do portal. Alunos que pausarem os avisos ficam de fora."}
                </p>
              </div>
            )}
            {(["news", "support"] as const).map((key) => (
              <label key={key} className="flex items-center gap-3">
                <input type="checkbox" className="size-4 shrink-0 accent-primary"
                  checked={rules[key]} onChange={(e) => update({ [key]: e.target.checked })} />
                {toggles[key]}
              </label>
            ))}
            <div className={row + " border-t pt-4"}>
              <span className={muted}>{report.done} ações concluídas · {report.failed} falhas</span>
              <Button disabled={busy || (rules.reminders && rules.channel === "whatsapp" && !canSend)}>
                Salvar regras
              </Button>
            </div>
            <p className="text-xs text-text-2">O retorno considera matrículas que registraram atividade após o último lembrete enviado. Cada aluno pode ter mais de uma matrícula.</p>
          </fieldset>
        </form>
      </Panel>
      <Panel
        title="Atividade por aula"
        icon={NotebookTabs}
        action={
          <Button variant="outline" onClick={() => download(report)}>
            <Download size={16} />
            Exportar CSV
          </Button>
        }
      >
        <p className={muted}>
          Inativas são aulas iniciadas e não concluídas sem atualização pelo prazo de retomada salvo. Dúvidas contabiliza respostas do tutor.
        </p>
        {!report.lessons.length && (
          <p>Cadastre aulas para acompanhar os indicadores.</p>
        )}
        <div className="max-h-96 divide-y overflow-y-auto">
          {report.lessons.map((l, i) => (
            <div
              key={i}
              className="grid grid-cols-3 gap-2 py-3 text-sm lg:grid-cols-7"
            >
              {cells(l).map((v, j) => (
                <div className="min-w-0 break-words" key={j}>
                  <span className="block text-xs text-text-2">
                    {columns[j]}
                  </span>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Panel>
      {message && (
        <p
          role="status"
          className="sticky bottom-0 rounded-xl border bg-card p-3"
        >
          {message}
        </p>
      )}
    </div>
  );
}
