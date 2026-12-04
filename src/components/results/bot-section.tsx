"use client";

import styles from "./results.module.css";
import { CalendarClock, UsersRound, ContactRound } from "lucide-react";
import type { BotBlockDto } from "@/lib/analytics";
import { BarChart } from "./bar-chart";
import { Rate, Section, ReportPanel } from "./section";
import { RateCard, StatCard } from "./stat-card";

/**
 * 019 — El trabajo del agente: si contesta, qué tan rápido, cuándo pasa a un
 * humano y —con la agenda encendida— cómo salen las citas. Todo sobre las
 * conversaciones que empezaron en el periodo, sin las del Laboratorio.
 */
export function BotSection({
  data,
  loading,
  error,
  agenda,
}: {
  data: BotBlockDto | null;
  loading: boolean;
  error: string | null;
  /** 015 — Sin la bandera AGENDA no se habla de citas en ningún lado. */
  agenda: boolean;
}) {
  return (
    <Section
      id="agente"
      title="O agente"
      hint={
        agenda
          ? "Acompanhe as respostas do agente, o tempo de atendimento, os encaminhamentos e os agendamentos."
          : "Acompanhe as respostas do agente, o tempo de atendimento e os encaminhamentos para uma pessoa."
      }
      loading={loading}
      error={error}
      hasData={!!data}
      emptyText="Nenhuma conversa neste período."
    >
      {data && (
        <div className="space-y-6">
          <div className={styles.metrics + " " + styles.four}>
            <StatCard
              label="Novas conversas"
              value={String(data.conversations)}
            />
            <RateCard
              label="Conversas respondidas pelo agente"
              rate={data.aiReplyRate}
              unit={
                data.aiReplyRate.sample === 1
                  ? "conversa com mensagem do cliente"
                  : "conversas com mensagem do cliente"
              }
            />
            <StatCard
              label="Tempo até a primeira resposta"
              value={
                data.firstResponseSeconds === null
                  ? "—"
                  : formatSegundos(data.firstResponseSeconds)
              }
              hint={
                data.firstResponseSample === 0
                  ? "o agente ainda não respondeu"
                  : `mediana de ${data.firstResponseSample} ${data.firstResponseSample === 1 ? "conversa" : "conversas"}`
              }
            />
            <RateCard
              label="Encaminhamentos para uma pessoa"
              rate={data.handoffRate}
              unit={data.handoffRate.sample === 1 ? "conversa" : "conversas"}
            />
          </div>

          {agenda && data.sessions && (
            <ReportPanel title="Agendamentos do período" icon={CalendarClock}>
              {data.sessions.booked === 0 ? (
                <p className="text-sm text-text-3">
                  Nenhum agendamento neste período.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5">
                  <StatCard
                    label="Agendamentos"
                    value={String(data.sessions.booked)}
                    hint={pendientes(data.sessions)}
                  />
                  <StatCard
                    label="Realizados"
                    value={String(data.sessions.done)}
                  />
                  <StatCard
                    label="Não compareceram"
                    value={String(data.sessions.noShow)}
                  />
                  <StatCard
                    label="Cancelados"
                    value={String(data.sessions.cancelled)}
                  />
                  <RateCard
                    label="Comparecimento"
                    rate={data.sessions.showRate}
                    unit={
                      data.sessions.showRate.sample === 1
                        ? "agendamento com presença ou falta registrada"
                        : "agendamentos com presença ou falta registrada"
                    }
                  />
                </div>
              )}
            </ReportPanel>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <ReportPanel
              title="Motivos de encaminhamento à equipe"
              icon={UsersRound}
            >
              <BarChart
                items={data.handoffs}
                emptyText="Nenhuma conversa foi encaminhada à equipe neste período."
              />
            </ReportPanel>
            <ReportPanel title="Ficha do lead" icon={ContactRound}>
              {data.fichaCoverage === null ? (
                // `null` NO es 0 %: es que el agente de esta instancia no escribe
                // ficha. Enseñar 0 % sería acusarlo de no hacer algo que nunca se
                // le pidió.
                <p className="text-sm text-text-3">
                  As fichas dos leads ainda não foram preenchidas. Sua equipe
                  pode preenchê-las no painel da conversa.
                </p>
              ) : (
                <>
                  <p className="text-sm">
                    <Rate
                      rate={data.fichaCoverage}
                      unit={
                        data.fichaCoverage.sample === 1
                          ? "contato novo"
                          : "contatos novos"
                      }
                    />
                  </p>
                  <p className="mt-1 text-xs text-text-3">
                    Quantos contatos novos deste período tiveram sua ficha
                    preenchida.
                  </p>
                </>
              )}
            </ReportPanel>
          </div>
        </div>
      )}
    </Section>
  );
}

/** Las citas del periodo que todavía no tienen desenlace (siguen agendadas). */
function pendientes(
  s: NonNullable<BotBlockDto["sessions"]>,
): string | undefined {
  const n = s.booked - s.done - s.noShow - s.cancelled;
  if (n <= 0) return undefined;
  return n === 1 ? "1 sem desfecho" : `${n} sem desfecho`;
}

/** Segundos en algo que se lee de un vistazo. */
export function formatSegundos(s: number): string {
  if (s < 60) return `${Math.round(s)} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${Math.round((s / 3600) * 10) / 10} h`;
}
