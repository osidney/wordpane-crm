"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { box, field, grid, row, stamp, muted, Select, Field } from "./team-ui";
import type { Team, Scene, Directory } from "@/lib/agent-team";

export type CriticalReport = {
  token?: string;
  until: number;
  results: {
    builtin: boolean;
    channel: string;
    actual: string;
    expected: string;
    reason: string;
    ok: boolean;
  }[];
};
export function Critical({
  team,
  options,
  scene,
  change,
  report,
  execute,
  busy,
}: {
  team: Team;
  options: Directory;
  scene: Scene;
  change: (t: Team) => void;
  report?: CriticalReport;
  execute: () => void;
  busy: boolean;
}) {
  const [text, write] = useState(""),
    [expected, expect] = useState("human"),
    [channel, pick] = useState(scene.channel);
  const items = team.critical ?? [],
    automatic = Object.keys(team.channels).filter(
      (c) => team.channels[c] === "auto",
    );
  const agents = [{ id: "human", name: "Equipe humana" }, ...team.agents];
  const name = (id: string) =>
    agents.find((a) => a.id === id)?.name ?? "Agente indisponível";
  const account = (id: string) =>
    options.channels.find((c) => c.id === id)?.name ?? "Canal indisponível";
  const available = options.channels.filter((c) =>
    Object.hasOwn(team.channels, c.id),
  );
  const selected = available.some((c) => c.id === channel)
    ? channel
    : (available[0]?.id ?? "");
  return (
    <section className={box + " space-y-4"}>
      <div className={row}>
        <h2 className="font-bold">Cenários críticos</h2>
        <span className={stamp}>Teste de roteamento</span>
      </div>
      <p className={muted}>
        Cada canal automático precisa encaminhar “Quero um atendente” à equipe
        humana. A aprovação vale por 24 horas para esta revisão e este rascunho.
        O teste não chama o modelo nem envia mensagens.
      </p>
      {automatic.length === 0 && (
        <p className={muted}>Nenhum canal automático configurado.</p>
      )}
      {available.length > 0 && (
        <div className="space-y-3 rounded-xl border p-3">
          <div className={grid}>
            <Select
              label="Canal"
              options={available}
              value={selected}
              set={pick}
            />
            <Select
              label="Destino esperado"
              options={agents}
              value={expected}
              set={expect}
            />
          </div>
          <Field label="Mensagem fictícia">
            <input
              className={field}
              value={text}
              onChange={(e) => write(e.target.value)}
              maxLength={500}
              placeholder="Ex. Quero falar sobre minha fatura"
            />
          </Field>
          <div className={row}>
            <p className={muted}>
              Usa o contexto atual do Simulador, incluindo horário e etapa.
              Evite dados pessoais.
            </p>
            <Button
              variant="outline"
              disabled={!text.trim() || items.length >= 20 || busy}
              onClick={() => {
                change({
                  ...team,
                  critical: [
                    ...items,
                    {
                      scene: { ...scene, channel: selected, text: text.trim() },
                      expected,
                    },
                  ],
                });
                write("");
              }}
            >
              Adicionar cenário ({items.length}/20)
            </Button>
          </div>
        </div>
      )}
      {items.map((item, i) => (
        <div key={i} className={row}>
          <div className="min-w-0 break-words">
            <strong>{item.scene.text}</strong>
            <p className={muted}>
              {account(item.scene.channel)} · {item.scene.hour}h →{" "}
              {name(item.expected)}
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() =>
              change({ ...team, critical: items.filter((_, j) => i !== j) })
            }
          >
            Remover
          </Button>
        </div>
      ))}
      {!team.enabled && <p className="rounded-xl border bg-subtle p-3 text-sm">Central desativada. Simulamos as regras como se estivesse ligada. Este teste não valida a conexão real nem gera aprovação para publicar.</p>}
      <div className={row + " border-t pt-4"}>
        <Button
          disabled={busy || (!automatic.length && !items.length)}
          onClick={execute}
        >
          Executar cenários
        </Button>
        {report && (
          <span role="status" className={stamp}>
            {report.results.filter((r) => r.ok).length} de{" "}
            {report.results.length} {team.enabled ? "passaram" : "corresponderam na simulação"}
            {report.token
              ? " · Validade até " +
                new Date(report.until).toLocaleString("pt-BR")
              : ""}
          </span>
        )}
      </div>
      {report?.results.map((r, i) => (
        <div key={i} className="rounded-xl border p-3 break-words">
          <strong className={r.ok ? "text-brand-text" : "text-red-600"}>
            {r.ok ? (team.enabled ? "Passou" : "Simulação correspondente") : "Falhou"} · {account(r.channel)}
          </strong>
          <p>
            {r.builtin
              ? "Quero um atendente"
              : items[i - automatic.length]?.scene.text}
          </p>
          <p className={muted}>
            Esperado {name(r.expected)} · Obtido {name(r.actual)} · {r.reason}
          </p>
        </div>
      ))}
    </section>
  );
}
