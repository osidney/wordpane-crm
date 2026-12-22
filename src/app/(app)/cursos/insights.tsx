"use client";
import { useEffect, useState } from "react";
import {
  AlarmClock,
  ChartNoAxesCombined,
  Download,
  Sparkles,
  NotebookTabs,
} from "lucide-react";
import { askCrm } from "@/components/ui/ask-crm";
import { Button } from "@/components/ui/button";
import { Panel, stack, row, muted } from "./shared";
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
  reminders: "Lembrar por e-mail após 3 dias sem começar ou 7 dias sem avançar",
  news: "Avisar por e-mail quando houver novas aulas",
  support:
    "Criar tarefa de acompanhamento para mim após duas tentativas sem aprovação",
};
export function Insights() {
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
          "Alunos com acesso vigente poderão receber e-mails automáticos, inclusive em matrículas anteriores.",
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
          Inativas são aulas iniciadas e não concluídas há pelo menos sete dias
          sem atualização. Dúvidas contabiliza respostas do tutor.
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
      <Panel title="Automações de aprendizagem" icon={AlarmClock}>
        {Object.entries(toggles).map(([key, label]) => (
          <label key={key} className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={report.rules[key as keyof typeof toggles]}
              onChange={(e) =>
                set({
                  ...report,
                  rules: { ...report.rules, [key]: e.target.checked },
                })
              }
            />
            {label}
          </label>
        ))}
        <div className={row}>
          <span className={muted}>
            {report.done} ações concluídas · {report.failed} falhas
          </span>
          <Button disabled={busy} onClick={() => submit("save")}>
            Salvar regras
          </Button>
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
