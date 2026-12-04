"use client";
import { useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  api,
  Field,
  Notice,
  useData,
  type Apify,
  type Outreach,
} from "./common";
import s from "./prospecting.module.css";

export function ProspectingSettings() {
  const [version, setVersion] = useState(0);
  const a = useData<Apify>("/api/prospecting/apify", version),
    o = useData<Outreach>("/api/prospecting/outreach", version);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function save(
    e: React.FormEvent<HTMLFormElement>,
    key: "apify" | "outreach",
  ) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    setBusy(key);
    setError("");
    setNotice("");
    const token = String(f.get("token") || "").trim();
    const body =
      key === "apify"
        ? {
            op: "settings",
            ...(token ? { token } : {}),
            maxResults: Number(f.get("maxResults")),
            maxChargeUsd: Number(f.get("maxChargeUsd")),
            monthlyBudgetUsd: Number(f.get("monthlyBudgetUsd")),
          }
        : {
            action: "policy",
            enabled: f.get("enabled") === "on",
            sender: f.get("sender") || "",
            templateId: f.get("templateId") || undefined,
          };
    try {
      await api("/api/prospecting/" + key, body);
      if (key === "apify") {
        const t = form.elements.namedItem("token") as HTMLInputElement;
        t.value = "";
      }
      setNotice("Configuração salva.");
      setVersion((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  return (
    <div className={s.stack}>
      <div>
        <Link
          href="/prospeccao"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Abrir prospecção
        </Link>
      </div>
      <Notice message={error || a.error || o.error} error />
      <Notice message={notice} />
      <div className={s.split}>
        {a.data ? (
          <form className={s.panel} onSubmit={(e) => void save(e, "apify")}>
            <h2>Pesquisa com Apify</h2>
            <Field label="Token de API">
              <input
                name="token"
                type="password"
                autoComplete="new-password"
                required={!a.data.configured}
                placeholder={
                  a.data.configured
                    ? "Token salvo · preencha para substituir"
                    : "Token da conta Apify"
                }
              />
            </Field>
            <Field label="Máximo de resultados por fonte">
              <input
                type="number"
                name="maxResults"
                min="1"
                max="100"
                defaultValue={a.data.maxResults}
                required
              />
            </Field>
            <Field label="Limite de custo por fonte (US$)">
              <input
                type="number"
                name="maxChargeUsd"
                min=".5"
                max="10"
                step=".01"
                defaultValue={a.data.maxChargeUsd}
                required
              />
            </Field>
            <Field label="Orçamento mensal (US$)">
              <input
                type="number"
                name="monthlyBudgetUsd"
                min=".5"
                max="500"
                step=".01"
                defaultValue={a.data.monthlyBudgetUsd}
                required
              />
            </Field>
            <p className={s.meta}>
              O limite de cada execução é a soma dos limites das fontes
              selecionadas.
            </p>
            <div>
              <Button disabled={!!busy}>Salvar limites e credencial</Button>
            </div>
          </form>
        ) : (
          !a.error && <p>Carregando configuração…</p>
        )}
        {o.data && (
          <form className={s.panel} onSubmit={(e) => void save(e, "outreach")}>
            <h2>Envio automático</h2>
            <p className={s.meta}>
              A IA prepara o rascunho. O envio automático exige uma conexão de
              WhatsApp e autorização registrada na ficha da empresa.
            </p>
            {o.data.aiProblem && <Notice message={o.data.aiProblem} error />}
            <Link className={s.link} href="/settings/ai">
              Revisar provedor de IA
            </Link>
            <label className="flex items-center gap-2 text-sm">
              <input
                name="enabled"
                type="checkbox"
                defaultChecked={o.data.policy?.enabled}
              />{" "}
              Habilitar abordagens automáticas
            </label>
            <Field label="Conexão de WhatsApp">
              <select name="sender" defaultValue={o.data.policy?.sender || ""}>
                <option value="">Selecione a conexão</option>
                {o.data.senders.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Modelo de mensagem">
              <select
                name="templateId"
                defaultValue={o.data.policy?.templateId || ""}
              >
                <option value="">Sem modelo</option>
                {o.data.templates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <p className={s.meta}>
              A equipe também pode revisar as abordagens e criar tarefas
              manualmente.
            </p>
            <div>
              <Button disabled={!!busy}>Salvar política de envio</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
