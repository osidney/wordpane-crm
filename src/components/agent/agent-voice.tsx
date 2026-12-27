"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Mic, Search, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Agent } from "@/lib/agent-team";
import { voiceModes, type VoiceSettings } from "@/lib/audio/voice-settings";

type Policy = NonNullable<Agent["policy"]>;
type Voice = { id: string; name: string };
const endpoint = "/api/settings/ai/voice";
const field =
  "mt-1.5 block w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-sm font-normal text-foreground focus:ring-2 focus:ring-ring";
export function AgentVoice({
  agent,
  update,
  children,
}: {
  agent: Agent;
  update: (delta: Policy) => void;
  children: ReactNode;
}) {
  const p = agent.policy ?? {};
  const [config, setConfig] = useState<{
    connected: boolean;
    settings: VoiceSettings;
  }>();
  const [query, setQuery] = useState("");
  const [list, setList] = useState<Voice[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [sample, setSample] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(endpoint, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!ctrl.signal.aborted) setConfig(data);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          setStatus("Não foi possível consultar a configuração de voz.");
      });
    return () => ctrl.abort();
  }, []);
  const sampleKey = JSON.stringify([
    p.voiceId,
    p.speed,
    p.greeting,
    agent.name,
  ]);
  useEffect(() => {
    setSample("");
  }, [sampleKey]);
  useEffect(
    () => () => {
      if (sample) URL.revokeObjectURL(sample);
    },
    [sample],
  );
  async function run(op: "preview" | "voices", next?: string) {
    if (!config?.connected || loading) return;
    setLoading(true);
    setStatus("");
    if (op === "preview") setSample("");
    try {
      const body =
        op === "voices"
          ? { op, query, cursor: next }
          : {
              op,
              ...config.settings,voiceId: p.voiceId || config.settings.voiceId,
              model: config.settings.model,
              speed: p.speed,
              text: (
                p.greeting ||
                "Olá, aqui é " + agent.name + ". Como posso ajudar?"
              ).slice(0, 350),
            };
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw Error();
      if (op === "voices") {
        const data = await response.json();
        setList((current) =>
          next ? [...current, ...data.voices] : data.voices,
        );
        setCursor(data.cursor);
        if (!next && !data.voices.length) setStatus("Nenhuma voz encontrada.");
      } else setSample(URL.createObjectURL(await response.blob()));
    } catch {
      setStatus("Confira a conexão da ElevenLabs, a voz e o acesso à conta.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 text-xs font-semibold">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm">
          <Mic size={16} className="text-brand-text" /> Voz do agente · WhatsApp
        </h3>
        <Link
          className="text-brand-text underline underline-offset-2"
          href="/settings/ai"
          target="_blank"
          rel="noopener"
        >
          Configurar voz ↗
        </Link>
      </div>
      <div className="rounded-xl bg-subtle p-3 font-normal leading-5">
        <p>
          {config
            ? config.connected
              ? "Empresa · " +
                voiceModes[config.settings.mode] +
                " · " +
                (config.settings.output === "audio" ? "Áudio" : "Áudio e texto")
              : "Voz sem configuração na empresa."
            : status || "Consultando configuração…"}
        </p>
        {!agent.permissions.includes("voice") ? (
          <p>Para enviar áudios, marque “Responder por voz” em Permissões.</p>
        ) : config && (!config.connected || config.settings.mode === "off") ? (
          <p>O agente responderá por texto até a empresa habilitar a voz.</p>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          Quando responder em áudio
          <select
            className={field}
            value={p.voiceMode ?? ""}
            onChange={(e) =>
              update({
                voiceMode: (e.target.value || undefined) as Policy["voiceMode"],
              })
            }
          >
            <option value="">Seguir o modo da empresa</option>
            <option value="incoming">Só ao receber áudio</option>
            <option value="off">Somente texto</option>
          </select>
        </label>
        <label>
          Formato da resposta
          <select
            className={field}
            disabled={p.voiceMode === "off"}
            value={p.voiceOutput ?? ""}
            onChange={(e) =>
              update({
                voiceOutput: (e.target.value ||
                  undefined) as Policy["voiceOutput"],
              })
            }
          >
            <option value="">Seguir o formato da empresa</option>
            <option value="audio">Áudio</option>
            <option value="both">Áudio e texto</option>
          </select>
        </label>
      </div>
      {children}
      {config?.connected && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1">
              Vozes da conta
              <input
                className={field}
                value={query}
                disabled={loading}
                placeholder="Nome da voz"
                maxLength={100}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCursor(undefined);
                  setList([]);
                }}
              />
            </label>
            <Button
              variant="outline"
              type="button"
              disabled={loading||!!config?.settings.provider&&config.settings.provider!=="elevenlabs"}
              onClick={() => run("voices")}
            >
              <Search size={14} />
              Buscar
            </Button>
          </div>
          <label>ID da voz no provedor<input className={field} maxLength={100} value={p.voiceId||""} onChange={e=>update({voiceId:e.target.value})}/></label>
          {list.length > 0 && (
            <label>
              Selecionar voz
              <select
                className={field}
                value={list.some((v) => v.id === p.voiceId) ? p.voiceId : ""}
                onChange={(e) => update({ voiceId: e.target.value })}
              >
                <option value="" disabled>
                  Escolha uma voz
                </option>
                {list.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          {cursor && (
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              onClick={() => run("voices", cursor)}
            >
              Mais vozes
            </Button>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              onClick={() => run("preview")}
            >
              <Volume2 size={14} />
              Gerar prévia
            </Button>
            <span className="font-normal text-text-2">
              A prévia consome créditos.
            </span>
          </div>
          {sample && (
            <audio
              aria-label="Prévia da voz"
              className="w-full"
              controls
              src={sample}
            />
          )}
        </>
      )}
      <p className="font-normal leading-5 text-text-2">
        Para entender áudios recebidos, configure também a transcrição.
        Agendamentos e confirmações protegidas seguem por escrito. Se a síntese
        falhar, a resposta segue por texto.
      </p>
      {config && (
        <p role="status">{loading ? "Consultando ElevenLabs…" : status}</p>
      )}
    </section>
  );
}
