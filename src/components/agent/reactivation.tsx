"use client";
import { useState, useEffect } from "react";
import { ArrowUpRight, RefreshCw, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { box, field, grid, row, stamp, muted, Select, Field } from "./team-ui";
import type {
  Audience,
  ReactivationOptions,
  ReactivationPreview,
} from "@/lib/agent-reactivation";
const path = "/api/agent/reactivation";
export function Reactivation() {
  const [options, set] = useState<ReactivationOptions>(),
    [audience, update] = useState<Audience>({
      sender: "",
      stage: "",
      service: "",
      idle: 30,
      frequency: 90,
    }),
    [preview, show] = useState<ReactivationPreview>(),
    [draft, save] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [seq, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok)
          throw Error(
            r.status === 403
              ? "Ative Campanhas e confira suas permissões na caixa de entrada."
              : "Não foi possível carregar as conexões.",
          );
        const data: ReactivationOptions = await r.json();
        if (!controller.signal.aborted) {
          set(data);
          update((old) => ({ ...old, sender: data.connections[0]?.id ?? "" }));
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) warn(e.message);
      });
    return () => controller.abort();
  }, [seq]);
  function change(patch: Partial<Audience>) {
    update({ ...audience, ...patch });
    show(undefined);
    warn("");
    save("");
  }
  async function submit(op: "preview" | "draft") {
    if (busy) return;
    warn("");
    wait(true);
    if (op === "preview") {
      save("");
      show(undefined);
    }
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op,
          audience,
          token: op === "draft" ? preview?.token : undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) show(undefined);
        warn(
          result.error?.message ||
            result.message ||
            "Revise as regras e a conexão antes de continuar.",
        );
        return;
      }
      if (op === "preview") show(result);
      else save(result.id);
    } catch {
      warn(
        "Não foi possível confirmar a operação. Confira suas campanhas antes de repetir.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className={box + " space-y-4"}>
      <div className={row}>
        <div className="flex items-center gap-2">
          <span className={stamp + " p-2"}>
            <UsersRound size={17} />
          </span>
          <h2 className="font-bold">Reativação de clientes</h2>
        </div>
        <a
          className="flex items-center gap-1 text-sm font-semibold text-brand-text"
          href="/campanhas"
        >
          Campanhas <ArrowUpRight size={15} />
        </a>
      </div>
      <p className={muted}>
        Selecione clientes inativos com histórico no WhatsApp. Confira a
        autorização e a frequência antes de preparar uma campanha.
      </p>
      {options?.connections.length ? (
        <>
          <fieldset className={grid} disabled={busy}>
            <Select
              label="Conta do WhatsApp"
              options={options.connections.map((c) => ({
                ...c,
                name: c.name + " · " + c.provider,
              }))}
              value={audience.sender}
              set={(sender) => change({ sender })}
            />
            <Select
              label="Etapa do funil"
              options={options.stages}
              blank="Todas as etapas"
              value={audience.stage}
              set={(stage) => change({ stage })}
            />
            <Field label="Dias sem interação">
              <input
                type="number"
                min={1}
                max={730}
                className={field}
                value={audience.idle || ""}
                onChange={(e) => change({ idle: Number(e.target.value) })}
              />
            </Field>
            <Field label="Dias desde a última campanha">
              <input
                type="number"
                min={1}
                max={730}
                className={field}
                value={audience.frequency || ""}
                onChange={(e) => change({ frequency: Number(e.target.value) })}
              />
            </Field>
            <Field label="Serviço de interesse">
              <input
                className={field}
                placeholder="Todos os serviços"
                maxLength={150}
                value={audience.service}
                onChange={(e) => change({ service: e.target.value })}
              />
            </Field>
            <div className="flex items-end justify-end">
              <Button
                variant="outline"
                disabled={
                  busy ||
                  ![audience.idle, audience.frequency].every(
                    (n) => Number.isInteger(n) && n >= 1 && n <= 730,
                  )
                }
                onClick={() => submit("preview")}
              >
                <RefreshCw size={15} />
                Atualizar prévia
              </Button>
            </div>
          </fieldset>
          <p className={muted}>
            Use intervalos de 1 a 730 dias. A frequência considera campanhas de
            toda a empresa. A autorização, os bloqueios e a atividade serão
            conferidos novamente antes do envio.
          </p>
        </>
      ) : options ? (
        <p className={muted}>
          Conecte uma conta do WhatsApp para definir o público.
        </p>
      ) : (
        !error && <p>Carregando conexões…</p>
      )}
      {(!options || !options.connections.length) && (
        <Button
          variant="outline"
          onClick={() => {
            warn("");
            reload((n) => n + 1);
          }}
        >
          Recarregar
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div
          className="space-y-3 rounded-xl border bg-subtle p-4"
          aria-live="polite"
        >
          <div className={grid}>
            <div>
              <strong className="text-lg">{preview.eligible} elegíveis</strong>
              <p className={muted + " break-words"}>
                {preview.examples.join(" · ")}
                {preview.eligible > 5 ? " …" : ""}
              </p>
            </div>
            <div>
              <strong className="text-lg">{preview.excluded} excluídos</strong>
              {Object.entries(preview.reasons).map(([key, n]) => (
                <p key={key} className={muted}>
                  {key} · {n}
                </p>
              ))}
            </div>
          </div>
          <div className={row}>
            <p className={muted}>
              Uma mensagem por contato. Revise o conteúdo e confirme o envio em
              Campanhas.
            </p>
            {draft ? (
              <a
                className={stamp + " p-3"}
                href={"/campanhas?rascunho=" + encodeURIComponent(draft)}
              >
                Abrir rascunho <ArrowUpRight size={15} />
              </a>
            ) : (
              <Button
                disabled={busy || !preview.eligible}
                onClick={() => submit("draft")}
              >
                Criar rascunho
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
