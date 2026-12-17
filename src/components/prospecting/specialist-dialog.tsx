"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import type { TeamDirectory } from "@/lib/work-queue";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { Field, Notice, api, useData } from "./common";
import type { SelectedCompany } from "./campaign-assignment";
import s from "./prospecting.module.css";

const endpoint = "/api/prospecting/specialists";
export type SpecialistDirectory = {
  revision: number;
  enabled: boolean;
  agents: { id: string; name: string; role: string }[];
};

export function SpecialistDialog({
  companies,
  team,
  service,
  onClose,
  onQueued,
  onView,
}: {
  companies: SelectedCompany[];
  team: TeamDirectory;
  service: string;
  onClose: () => void;
  onQueued: (skipped: string[]) => void;
  onView: () => void;
}) {
  const { data, error } = useData<SpecialistDirectory>(endpoint);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [result, setResult] = useState<{ queued: number; skipped: string[] }>();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !data || result) return;
    setBusy(true);
    setFailure("");
    const values = new FormData(e.currentTarget);
    try {
      const response = await api<{ queued: number; skipped: string[] }>(
        endpoint,
        {
          agentId: values.get("agentId"),
          ownerId: values.get("ownerId"),
          service: values.get("service"),
          companyIds: companies.map((c) => c.id),
          revision: data.revision,
        },
      );
      setResult(response);
      onQueued(response.skipped);
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <CrmDialog
      title="Qualificar com agente"
      description={
        companies.length === 1
          ? companies[0]?.name
          : companies.length + " empresas selecionadas"
      }
      icon={Sparkles}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {result ? "Fechar" : "Cancelar"}
          </Button>
          {result ? (
            <Button onClick={onView}>Ver abordagens</Button>
          ) : (
            <Button
              type="submit"
              form="prospect-specialist"
              disabled={busy || !data?.agents.length}
            >
              {busy ? "Solicitando…" : "Solicitar análise"}
            </Button>
          )}
        </>
      }
    >
      {result ? (
        <div className={s.stack}>
          <Notice
            message={
              result.queued
                ? `${result.queued} de ${companies.length} na fila de análise. Acompanhe os rascunhos em Abordagens.`
                : "Nenhuma ficha foi alterada."
            }
          />
          {!!result.skipped.length && (
            <details className={s.record}>
              <summary>Fichas preservadas ({result.skipped.length})</summary>
              <p className={s.meta}>
                A empresa já tem trabalho registrado ou está indisponível para
                análise.
              </p>
              <ul>
                {companies
                  .filter((c) => result.skipped.includes(c.id))
                  .map((c) => (
                    <li key={c.id}>{c.name}</li>
                  ))}
              </ul>
            </details>
          )}
        </div>
      ) : (
        <form className={s.stack} id="prospect-specialist" onSubmit={submit}>
          <Notice message={failure || error} error />
          {!data && !error && <p role="status">Consultando equipe…</p>}
          {data &&
            (!data.agents.length ? (
              <Notice
                message={
                  data.enabled
                    ? "Publique um agente ativo com a permissão Atualizar qualificação."
                    : "A central multicanal precisa estar ativa na equipe publicada."
                }
              />
            ) : (
              <>
                <Field label="Serviço ou oferta">
                  <input
                    required
                    name="service"
                    maxLength={150}
                    defaultValue={service}
                    placeholder="Ex. Hospedagem gerenciada para lojas virtuais"
                  />
                </Field>
                <div className={s.grid}>
                  <Field label="Especialista de IA">
                    <select required name="agentId" defaultValue="">
                      <option value="">Escolher agente</option>
                      {data.agents.map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.name} · {a.role}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Vendedor responsável">
                    <select required name="ownerId" defaultValue={team.current}>
                      {team.members.map((m) => (
                        <option value={m.id} key={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className={s.record}>
                  <strong>Revisão antes do contato</strong>
                  <p className={s.meta}>
                    O agente usa a ficha e as fontes salvas para avaliar a
                    aderência e sugerir uma abordagem. Para buscar dados novos,
                    use Enriquecer seleção antes da análise.
                  </p>
                  <p className={s.meta}>
                    A análise consome créditos de IA. Rascunhos existentes serão
                    preservados. Nenhuma mensagem será enviada por esta ação.
                  </p>
                </div>
              </>
            ))}
        </form>
      )}
    </CrmDialog>
  );
}
