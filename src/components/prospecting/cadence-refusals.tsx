"use client";
import { askCrm } from "@/components/ui/ask-crm";
import ui from "./cadence-panels.module.css";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { channels } from "@/lib/prospect-cadence";
import type { RefusalState } from "@/server/prospecting/cadence-refusals";
import { api, Field, Notice, useData, when } from "./common";

export function CadenceRefusals({
  id,
  version,
  changed,
}: {
  id: string;
  version: number;
  changed: () => void;
}) {
  const [open, toggle] = useState(false);
  const [channel, choose] = useState("");
  const [proof, write] = useState("");
  const [busy, wait] = useState(false);
  const [notice, set] = useState<{ text: string; error: boolean }>();
  const path = "/api/prospecting/companies/" + id + "/refusals";
  const { data, error } = useData<RefusalState>(open ? path : null, version);
  const target = data?.targets.find((t) => t.channel === channel);
  async function save() {
    if (
      !target ||
      busy ||
      !(await askCrm({title:"Consentimento da cadência", message:(target.refusal
          ? "Registrar novo consentimento para "
          : "Bloquear cadências para ") +
          target.destination +
          " em todas as fichas deste destino?", confirmLabel:target.refusal?"Registrar consentimento":"Bloquear cadências", tone:target.refusal?"success":"warning"}))
    )
      return;
    wait(true);
    try {
      await api(path, {
        channel: target.channel,
        destination: target.destination,
        refusal: target.refusal,
        evidence: proof,
        confirmed: true,
      });
      set({
        error: false,
        text: target.refusal
          ? "Consentimento registrado. Revise as permissões do canal e crie um novo plano."
          : "Recusa registrada. Cadências interrompidas para o destino.",
      });
      choose("");
      write("");
      changed();
    } catch (e) {
      set({ error: true, text: (e as Error).message });
    } finally {
      wait(false);
    }
  }
  return (
    <details
      className={ui.panel}
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>
        <ShieldCheck size={16} aria-hidden />
        Recusas e novo consentimento <ChevronDown size={15} aria-hidden />
      </summary>
      <div className={ui.content}>
        <p className={ui.help}>
          Registre também recusas por ligação ou áudio. O bloqueio vale para
          todas as cadências com esse destino. As autorizações dos canais são
          independentes.
        </p>
        <Notice error message={error} />
        {data &&
          (data.targets.length ? (
            <Field label="Canal e destino">
              <select
                value={channel}
                disabled={busy}
                onChange={(e) => {
                  choose(e.target.value);
                  write("");
                  set(undefined);
                }}
              >
                <option value="">Selecione o destino</option>
                {data.targets.map((t) => (
                  <option key={t.channel} value={t.channel}>
                    {channels[t.channel]} · {t.destination}
                    {t.refusal ? " · Recusado" : ""}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <p>Cadastre um telefone ou e-mail para registrar recusas.</p>
          ))}
        {target && (
          <p className={ui.help}>
            Destino · <strong>{target.destination}</strong>
          </p>
        )}
        {target?.since && (
          <p>
            Recusa registrada em {when(target.since)}. Apenas a administração
            pode registrar um novo consentimento.
          </p>
        )}
        {target && data?.canRecord && (!target.refusal || data.admin) && (
          <>
            <Field
              label={
                target.refusal
                  ? "Data e referência da prova do novo consentimento"
                  : "Origem e data da recusa"
              }
            >
              <textarea
                rows={2}
                placeholder="Inclua pelo menos 8 caracteres"
                maxLength={320}
                value={proof}
                disabled={busy}
                onChange={(e) => write(e.target.value)}
              />
            </Field>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || proof.trim().length < 8}
              onClick={save}
            >
              {target.refusal
                ? "Confirmar novo consentimento"
                : "Registrar recusa"}
            </Button>
          </>
        )}
        <Notice message={notice?.text} error={notice?.error} />
      </div>
    </details>
  );
}
