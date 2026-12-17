"use client";
import { useState } from "react";
import { Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  connectorSchema,
  connectors,
  type Connector,
} from "@/lib/agent-connectors";
import { Field, Select, field, grid, muted, row } from "./team-ui";
const initial: Connector = {
  kind: "api",
  address: "",
  range: "",
  secret: "",
  path: "",
  fields: "",
};
export function ConnectorSource({
  apply,
  cancel,
}: {
  apply: (kind: Connector["kind"], receipt: string, body: string) => void;
  cancel: () => void;
}) {
  const [c, set] = useState(initial),
    [busy, wait] = useState(false),
    [message, tell] = useState("");
  const google = ["drive", "sheets"].includes(c.kind);
  const woo = c.kind === "woocommerce";
  const enter = (k: keyof Omit<Connector, "kind">) => ({
    className: field,
    value: c[k],
    autoComplete: "off",
    onChange: (e: { target: { value: string } }) => {
      set({ ...c, [k]: e.target.value });
      tell("");
    },
  });
  async function preview() {
    wait(true);
    tell("");
    try {
      const res = await fetch("/api/agent/knowledge/connector", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(c),
      });
      const data = await res.json();
      if (!res.ok) {
        tell(data.error?.message || "Falha na consulta.");
        return;
      }
      apply(c.kind, data.receipt, data.body);
    } catch {
      tell("Serviço indisponível. Tente novamente.");
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset
      disabled={busy}
      className="min-w-0 space-y-3 rounded-xl border bg-subtle p-4"
    >
      <div className={row}>
        <strong className="flex items-center gap-2">
          <Plug size={16} />
          Conectar fonte
        </strong>
        <Button variant="ghost" size="sm" onClick={cancel}>
          Cancelar conexão
        </Button>
      </div>
      <Select
        label="Serviço"
        options={Object.entries(connectors).map(([id, name]) => ({ id, name }))}
        value={c.kind}
        set={(v) => {
          set({ ...initial, kind: v as Connector["kind"] });
          tell("");
        }}
      />
      <p className={muted}>
        {google
          ? "Compartilhe apenas o arquivo desejado como leitor com a conta de serviço. " +
            (c.kind === "drive"
              ? "Aceita documentos Google, TXT e CSV."
              : "A primeira linha deve conter os nomes das colunas.")
          : woo
            ? "Use uma chave de leitura. Importa nome, SKU, preço, estoque e link de produtos publicados e visíveis no catálogo."
            : "Use um endereço HTTPS de consulta GET que retorne JSON, sem parâmetros ou credenciais na URL. Informe apenas campos públicos para atendimento."}
      </p>
      <Field
        label={
          google
            ? "ID do arquivo"
            : woo
              ? "Endereço da loja"
              : "Endereço da consulta"
        }
      >
        <input
          {...enter("address")}
          placeholder={
            google
              ? "ID entre /d/ e /edit"
              : woo
                ? "https://loja.exemplo.com"
                : "https://api.exemplo.com/catalogo"
          }
        />
      </Field>
      {c.kind === "sheets" && (
        <Field label="Intervalo">
          <input {...enter("range")} placeholder="Produtos!A1:D80" />
        </Field>
      )}
      {!google && !woo && (
        <div className={grid}>
          <Field label="Caminho da lista (opcional)">
            <input {...enter("path")} placeholder="data.items" />
          </Field>
          <Field label="Campos permitidos">
            <input
              {...enter("fields")}
              placeholder="nome, preco, estoque.status"
            />
          </Field>
        </div>
      )}
      {google ? (
        <Field label="Chave JSON da conta de serviço">
          <input
            type="file"
            accept=".json,application/json"
            className={field}
            onChange={async (e) => {
              const f = e.currentTarget.files?.[0];
              if (!f) return;
              set((old) => ({ ...old, secret: "" }));
              if (f.size > 8000) {
                tell("Arquivo maior que 8 KB.");
                return;
              }
              wait(true);
              try {
                const secret = await f.text();
                set((old) => ({ ...old, secret }));
              } catch {
                tell("Não foi possível ler a chave.");
              } finally {
                wait(false);
              }
            }}
          />
        </Field>
      ) : (
        <Field
          label={
            woo ? "Chave e segredo (ck_…:cs_…)" : "Token Bearer (opcional)"
          }
        >
          <input type="password" {...enter("secret")} />
        </Field>
      )}
      <p className={muted}>
        A conexão faz uma leitura externa. Confira a prévia e retire dados
        pessoais antes de publicar. Atualizações futuras exigem revisão.
      </p>
      {message && <p role="alert">{message}</p>}
      <Button
        variant="outline"
        disabled={busy || !connectorSchema.safeParse(c).success}
        onClick={preview}
      >
        {busy ? "Consultando…" : "Consultar e revisar conteúdo"}
      </Button>
    </fieldset>
  );
}
