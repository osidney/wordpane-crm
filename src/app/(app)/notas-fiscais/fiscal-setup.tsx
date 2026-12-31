"use client";

import { useState } from "react";
import { Building2, Calculator, Check, FileCheck2, Landmark, Settings2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Config } from "@/server/fiscal/provider";
import { manage } from "./actions";
import { NationalSettings, RemoveCertificate, type Certificate } from "./national-settings";
import styles from "./fiscal.module.css";

type SetupProps = {
  config: (Config & { sandbox: boolean; production: boolean; certificate?: Certificate | null }) | null;
  owner?: boolean;
  company?: { cnpj: string; name: string };
  fields: readonly string[];
  local: boolean;
  preparing: boolean;
  inter?: string;
};

const options = [
  { value: "nacional", label: "Emissor Nacional", detail: "Certificado A1 da empresa", icon: ShieldCheck },
  { value: "asaas", label: "Asaas", detail: "Conexão do Financeiro", icon: Landmark },
  { value: "notaas", label: "Notaas", detail: "Chave do projeto", icon: FileCheck2 },
] as const;

export function FiscalSetup({ config, owner = false, fields, local, preparing, company, inter }: SetupProps) {
  const [provider, setProvider] = useState(inter ? "nacional" : config?.provider ?? (owner ? "nacional" : "asaas"));
  const locked = !owner && (!!inter || config?.provider === "nacional");
  const certificate = !local && owner ? config?.certificate : null;
  return (
    <div className={styles.stack}>
      <div className={styles.heading}>
        <Settings2 aria-hidden size={21} />
        <div>
          <h2>Configuração fiscal</h2>
          <p>{inter
            ? "Configure o Emissor Nacional para preparar a nota da cobrança do Banco Inter."
            : preparing
            ? "Configure o emissor para continuar a criação da primeira nota."
            : "Parâmetros para as próximas notas de serviço."}</p>
        </div>
      </div>
      {local && <p className={styles.warning}>Ambiente de demonstração. Use dados fictícios. O envio ao emissor está bloqueado.</p>}
      <div role="group" aria-label="Escolha do emissor" className={styles.emitters}>
        {options.map(({ value, label, detail, icon: Icon }) => (
          <button
            key={value}
            type="button"
            disabled={locked || (value === "nacional" && !owner) || (!!inter && value !== "nacional")}
            aria-pressed={value === provider}
            onClick={() => setProvider(value)}
          >
            <Icon size={20} aria-hidden />
            <span>{label}<small>{value === "nacional" && !owner ? "Configuração pelo proprietário" : detail}</small></span>
            {value === provider && <Check size={16} aria-hidden />}
          </button>
        ))}
      </div>
      {locked ? (
        <p className={styles.warning}>Somente o proprietário pode alterar a configuração do Emissor Nacional ou trocar de emissor.</p>
      ) : provider === "nacional" ? (
        <NationalSettings
          config={config?.provider === "nacional" ? config : null}
          company={company}
          certificate={certificate}
          local={local}
          preparing={preparing}
          inter={inter}
        />
      ) : (
        <ExternalSettings key={provider} provider={provider} config={config} fields={fields} local={local} preparing={preparing} />
      )}
      {certificate && <RemoveCertificate certificate={certificate} />}
    </div>
  );
}

function ExternalSettings({ provider, config, fields, local, preparing }: SetupProps & { provider: "asaas" | "notaas" }) {
  const current = config?.provider === provider ? config : null;
  const [env, setEnv] = useState(local ? "sandbox" : current?.environment ?? "sandbox");
  const asaas = provider === "asaas";
  const saved = env === "sandbox" ? config?.sandbox : config?.production;
  const taxes = current?.taxes ?? {};
  const extras = Object.fromEntries(
    Object.entries(taxes).filter(([key]) => key !== "retainIss" && !fields.includes(key)),
  );
  return (
    <form action={manage} className={styles.stack}>
      <input type="hidden" name="action" value="config" />
      <input type="hidden" name="provider" value={provider} />
      {preparing && <input type="hidden" name="prepare" value="nova" />}
      <section className={styles.panel}>
        <h3 className={styles.section}><Building2 size={18} aria-hidden /> Emissor e serviço</h3>
        <div className={styles.body}>
          <div className={styles.columns}>
            <label>
              Ambiente
              <select name="environment" value={env} onChange={(e) => setEnv(e.target.value === "production" && !local ? "production" : "sandbox")}>
                <option value="sandbox">Homologação</option>
                {!local && <option value="production">Produção</option>}
              </select>
            </label>
            {!asaas && !local && (
              <label>
                Chave do Notaas
                <input
                  key={env}
                  name="key"
                  type="password"
                  autoComplete="new-password"
                  maxLength={500}
                  required={!saved}
                  placeholder={saved ? "Salva · deixe em branco para manter" : "Chave para este ambiente"}
                />
              </label>
            )}
          </div>
          <div className={styles.columns}>
            <label>
              Nome do serviço
              <input required name="service" minLength={2} maxLength={150} defaultValue={current?.service} />
            </label>
            <label>
              {asaas ? "Código ou ID do serviço municipal" : "Código nacional do serviço"}
              <input required name="code" maxLength={50} defaultValue={current?.code} />
            </label>
          </div>
          {asaas ? (
            <label><input type="checkbox" name="useId" defaultChecked={current?.useId} /> Usar o ID da lista de serviços municipais do Asaas</label>
          ) : (
            <small>Informe o código nacional de seis dígitos. Os tributos seguem as regras do projeto no Notaas. A homologação apenas valida os dados.</small>
          )}
        </div>
      </section>
      <fieldset className={styles.panel} hidden={!asaas} disabled={!asaas}>
        <h3 className={styles.section}><Calculator size={18} aria-hidden /> Tributos do Asaas</h3>
        <div className={styles.body}>
          <small>Confira a retenção e as alíquotas com a contabilidade. Informe zero quando aplicável.</small>
          <div className={styles.taxes}>
            <label>
              ISS retido pelo tomador
              <select
                required
                name="retention"
                defaultValue={typeof taxes.retainIss === "boolean" ? (taxes.retainIss ? "sim" : "nao") : ""}
              >
                <option value="">Selecione</option>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
              </select>
            </label>
            {fields.map((field) => (
              <label key={field}>
                {field.toUpperCase()} (%){field === "iss" && " · obrigatório"}
                <input
                  type="number"
                  required={field === "iss"}
                  name={field}
                  min={0}
                  max={100}
                  step="any"
                  defaultValue={String(taxes[field] ?? "")}
                />
              </label>
            ))}
          </div>
          <details className={styles.technical}>
            <summary>Outros campos fiscais</summary>
            <label>
              JSON opcional
              <textarea rows={3} maxLength={4000} name="taxes" defaultValue={Object.keys(extras).length ? JSON.stringify(extras) : ""} placeholder="{}" />
            </label>
          </details>
        </div>
      </fieldset>
      <section className={styles.panel}>
        <div className={styles.body}>
          <label>
            <input type="checkbox" name="automatic" defaultChecked={current?.automatic} />
            Emitir automaticamente após pagamento de contratos elegíveis
          </label>
          {!local && env === "production" && (
            <label className={styles.warning}>
              <input type="checkbox" name="confirm" required />
              Confirmo a configuração para emissões reais em produção.
            </label>
          )}
          {!local && <small>Complete o cadastro fiscal, o certificado e a configuração municipal no emissor.</small>}
          <div className={styles.actions}>
            <Button><Check size={16} aria-hidden /> {preparing ? "Salvar e continuar" : "Salvar configuração"}</Button>
          </div>
        </div>
      </section>
    </form>
  );
}
