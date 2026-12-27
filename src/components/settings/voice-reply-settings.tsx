"use client";

import Image from "next/image";
import Link from "next/link";
import { LabelSelector } from "@/components/contact-labels";
import { useEffect, useState } from "react";
import { AudioLines, Headphones, Search, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  voiceDefaults,
  voiceModes,
  type VoiceSettings,
} from "@/lib/audio/voice-settings";

const endpoint = "/api/settings/ai/voice";
const selectStyles =
  "h-10 w-full min-w-0 truncate rounded-xl border bg-background px-3 text-sm";
type Choice = { id: string; name: string };
type Operation = "models" | "voices" | "preview" | "save";

export function VoiceReplySettings() {
  const [connections, store] = useState<
    { id: string; name: string; vendor: string }[]
  >([]);
  useEffect(() => {
    void fetch("/api/settings/ai/center")
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => store(v?.connections ?? []))
      .catch(() => {});
  }, []);
  const [settings, setSettings] = useState<VoiceSettings>(voiceDefaults);
  const [connected, setConnected] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<Operation | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [models, setModels] = useState<Choice[]>();
  const [voices, setVoices] = useState<Choice[]>();
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState<string>();
  const [previewText, setPreviewText] = useState(
    "Olá! Sou a assistente virtual da equipe. Vou te passar os detalhes do plano por escrito.",
  );
  const [audio, setAudio] = useState("");

  useEffect(() => {
    let alive = true;
    void fetch(endpoint, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Não foi possível carregar as configurações de voz.");
        const result = await response.json();
        if (alive) {
          setSettings(result.settings);
          setConnected(result.elevenConnected ?? result.connected);
        }
      })
      .catch((err) => {
        if (alive) setError(err.message);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio);
    },
    [audio],
  );

  function update(fields: Partial<VoiceSettings>) {
    setAudio("");
    setSettings((current) => ({ ...current, ...fields }));
    setNotice("");
  }

  async function request(op: Operation, more = false) {
    setBusy(op);
    setError("");
    setNotice("");
    try {
      const body =
        op === "save"
          ? { ...settings, apiKey }
          : op === "voices"
            ? { op, apiKey, query: search, cursor: more ? cursor : undefined }
            : op === "preview"
              ? {
                  ...settings,
                  op,
                  apiKey,
                  model: settings.model,
                  voiceId: settings.voiceId,
                  text: previewText,
                }
              : { op, apiKey };
      const response = await fetch(endpoint, {
        method: op === "save" ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        throw new Error(
          problem?.error?.message ?? "Não foi possível concluir esta ação.",
        );
      }
      if (op === "preview") {
        setAudio(URL.createObjectURL(await response.blob()));
        return;
      }
      const data = await response.json();
      if (op === "voices") {
        setVoices((current) =>
          more ? [...(current ?? []), ...data.voices] : data.voices,
        );
        setCursor(data.cursor ?? undefined);
      } else if (op === "models") setModels(data.models);
      else {
        if (eleven) setConnected(true);
        setApiKey("");
        setNotice("Configuração de voz salva.");
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Não foi possível concluir esta ação.",
      );
    } finally {
      setBusy(null);
    }
  }

  const eleven = !settings.provider || settings.provider === "elevenlabs";
  const hasKey = !eleven ? !!settings.connection : connected || !!apiKey.trim();
  const validSelection = !!settings.model.trim() && !!settings.voiceId.trim();
  return (
    <Card id="voz" className="min-w-0 overflow-hidden [overflow-wrap:anywhere]">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Volume2 size={19} className="text-brand-text" aria-hidden /> Voz da
          IA no WhatsApp
        </CardTitle>
        <CardDescription>
          Transforme as respostas dos agentes em mensagens de voz. Cada geração
          usa créditos do provedor.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(["elevenlabs", "openai", "google", "openrouter"] as const).map(
            (v, i) => (
              <button
                key={v}
                type="button"
                disabled={!!busy}
                aria-pressed={(settings.provider || "elevenlabs") === v}
                className="flex items-center gap-3 rounded-2xl border p-4 text-left text-sm font-semibold aria-pressed:border-brand aria-pressed:bg-brand-tint"
                onClick={() => {
                  if ((settings.provider || "elevenlabs") === v) return;
                  setApiKey("");
                  setModels(undefined);
                  setVoices(undefined);
                  setError("");
                  setCursor(undefined);
                  setSearch("");
                  update({
                    provider: v,
                    connection: connections.find((c) => c.vendor === v)?.id,
                    model: [
                      "eleven_flash_v2_5",
                      "gpt-4o-mini-tts",
                      "gemini-3.8-flash-tts",
                      "openai/gpt-4o-mini-tts",
                    ][i],
                    voiceId: ["", "coral", "Kore", "coral"][i],
                    style: "",
                    rate: 0,
                    mode: "off",
                    manual: false,
                  });
                }}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border bg-white text-black" aria-hidden>
                  {v === "elevenlabs" ? <span className="h-5 w-3 border-x-[5px] border-black" /> :
                    <Image width={21} height={21} alt="" src={"/brand/ai/" + (v==="google"?"gemini-color":v) + ".svg"} />}
                </span>
                {["ElevenLabs", "OpenAI", "Google Gemini", "OpenRouter"][i]}
              </button>
            ),
          )}
        </div>
        {eleven ? (
          <div className="space-y-2">
            <Label htmlFor="voice-key">Chave da API da ElevenLabs</Label>
            <Input
              id="voice-key"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              type="password"
              autoComplete="new-password"
              placeholder={
                connected
                  ? "Deixe em branco para manter a chave salva"
                  : undefined
              }
            />
          </div>
        ) : (
          <label className="grid gap-2 text-sm">
            Conexão da Central de IA
            <select
              className={selectStyles}
              value={settings.connection || ""}
              onChange={(e) =>
                update({ connection: e.target.value || undefined })
              }
            >
              <option value="">Escolha uma conexão</option>
              {connections
                .filter((c) => c.vendor === settings.provider)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <Link href="/settings/ai" className="text-brand-text">
              Gerenciar conexões →
            </Link>
            <small>
              Confirme o código do modelo e a voz disponíveis na sua conta antes
              de ativar.
            </small>
          </label>
        )}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="voice-model">Modelo de voz</Label>
            <div className="flex flex-wrap items-end justify-end gap-2">
              <Input
                className="min-w-0 flex-1 basis-32"
                id="voice-model"
                value={settings.model}
                onChange={(event) => update({ model: event.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                style={{ display: eleven ? undefined : "none" }}
                disabled={!hasKey || !!busy}
                onClick={() => void request("models")}
              >
                <Search size={15} aria-hidden />
                Buscar modelos
              </Button>
            </div>
            {models && (
              <select
                aria-label="Modelos disponíveis"
                className={selectStyles}
                value={
                  models.some((item) => item.id === settings.model)
                    ? settings.model
                    : ""
                }
                onChange={(event) => update({ model: event.target.value })}
              >
                <option value="" disabled>
                  {models.length
                    ? "Selecione um modelo"
                    : "Nenhum modelo disponível"}
                </option>
                {models.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="voice-id">Voz</Label>
            <div className="flex flex-wrap items-end justify-end gap-2">
              <Input
                className="min-w-0 flex-1 basis-32"
                id="voice-id"
                placeholder="ID da voz"
                value={settings.voiceId}
                onChange={(event) => update({ voiceId: event.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                style={{ display: eleven ? undefined : "none" }}
                disabled={!hasKey || !!busy}
                onClick={() => void request("voices")}
              >
                <Search size={15} aria-hidden />
                Buscar vozes
              </Button>
            </div>
            {voices && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-end justify-end gap-2 [&>input]:min-w-0 [&>input]:flex-1 [&>input]:basis-32">
                  <Input
                    aria-label="Nome da voz"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Buscar pelo nome"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => void request("voices")}
                  >
                    Filtrar
                  </Button>
                </div>
                <select
                  aria-label="Vozes disponíveis"
                  className={selectStyles}
                  value={
                    voices.some((item) => item.id === settings.voiceId)
                      ? settings.voiceId
                      : ""
                  }
                  onChange={(event) => update({ voiceId: event.target.value })}
                >
                  <option value="" disabled>
                    {voices.length
                      ? "Selecione uma voz"
                      : "Nenhuma voz encontrada"}
                  </option>
                  {voices.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                {cursor && (
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => void request("voices", true)}
                  >
                    Mais vozes
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(15rem,40%)),1fr))] gap-4 rounded-2xl border bg-subtle p-4">
          <label className="grid gap-2 text-sm">
            Estimativa em R$ por mil caracteres
            <Input
              type="number"
              min="0"
              step="0.001"
              value={settings.rate ?? 0}
              onChange={(e) => update({ rate: +e.target.value })}
            />
            <small>Zero indica custo desconhecido.</small>
          </label>
          <label className="grid gap-2 text-sm">
            Velocidade · {settings.speed ?? 1}×
            <input
              className="accent-brand"
              type="range"
              min=".7"
              max="1.2"
              step=".05"
              value={settings.speed ?? 1}
              onChange={(e) => update({ speed: +e.target.value })}
            />
          </label>
          {(settings.provider === "google" ||
            (settings.provider === "openai" &&
              settings.model.includes("gpt-4o"))) && (
            <label className="grid gap-2 text-sm">
              Estilo da fala
              <Input
                value={settings.style || ""}
                placeholder="Tom cordial e ritmo natural"
                maxLength={200}
                onChange={(e) => update({ style: e.target.value })}
              />
            </label>
          )}
          <div className="space-y-2">
            <Label htmlFor="voice-mode">Quando enviar áudio</Label>
            <select
              id="voice-mode"
              className={selectStyles}
              value={settings.mode}
              onChange={(event) =>
                update({ mode: event.target.value as VoiceSettings["mode"] })
              }
            >
              {Object.entries(voiceModes).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {settings.mode === "label" && (
            <div className="grid gap-2 text-sm">
              Preferência do contato
              <LabelSelector
                value={settings.labelId || ""}
                onChange={(id) => update({ labelId: id || undefined })}
                all="Selecione uma etiqueta"
              />
              <Link className="text-brand-text" href="/settings/etiquetas">
                Gerenciar etiquetas →
              </Link>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!settings.manual}
              onChange={(e) => update({ manual: e.target.checked })}
            />
            Permitir gerar áudio manualmente na conversa
          </label>
          <div className="space-y-2">
            <Label htmlFor="voice-output">Formato da resposta</Label>
            <select
              id="voice-output"
              className={selectStyles}
              value={settings.output}
              onChange={(event) =>
                update({
                  output: event.target.value as VoiceSettings["output"],
                })
              }
            >
              <option value="both">
                Áudio seguido dos detalhes por escrito
              </option>
              <option value="audio">Somente áudio</option>
            </select>
            <p className="text-xs text-muted-foreground">
              Links e dados para copiar seguem também por escrito.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="voice-intro">Apresentação por voz</Label>
            <select
              id="voice-intro"
              className={selectStyles}
              value={settings.introduction}
              onChange={(event) =>
                update({
                  introduction: event.target
                    .value as VoiceSettings["introduction"],
                })
              }
            >
              <option value="first">Na primeira resposta por voz</option>
              <option value="always">Em cada resposta por voz</option>
              <option value="off">Sem apresentação automática</option>
            </select>
            <p className="text-xs text-muted-foreground">
              Usa o nome da IA e o primeiro nome do contato, quando disponível.
            </p>
          </div>
          {settings.mode === "incoming" && settings.introduction !== "off" && (
            <label className="flex items-start gap-2 self-center text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0"
                checked={settings.introduceOnText}
                onChange={(event) =>
                  update({ introduceOnText: event.target.checked })
                }
              />
              Apresentar por voz mesmo se a primeira mensagem for por escrito
            </label>
          )}
        </div>
        <details className="rounded-xl border px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">
            Testar a voz
          </summary>
          <div className="mt-3 space-y-3">
            <Label htmlFor="voice-preview">Texto de teste</Label>
            <textarea
              id="voice-preview"
              rows={3}
              maxLength={350}
              value={previewText}
              onChange={(event) => setPreviewText(event.target.value)}
              className="w-full rounded-xl border bg-background p-3 text-sm"
            />
            <Button
              variant="outline"
              type="button"
              disabled={
                !hasKey || !validSelection || !previewText.trim() || !!busy
              }
              onClick={() => void request("preview")}
            >
              <Headphones size={17} aria-hidden />
              {busy === "preview" ? "Gerando…" : "Gerar prévia"}
            </Button>
            {audio && (
              <audio
                controls
                src={audio}
                className="block max-w-full"
                aria-label="Prévia da voz da IA"
              />
            )}
          </div>
        </details>

        <Button
          className="ml-auto flex h-auto min-h-9 max-w-full whitespace-normal max-sm:w-full"
          type="button"
          disabled={!hasKey || !validSelection || !!busy}
          onClick={() => void request("save")}
        >
          <AudioLines size={16} aria-hidden />
          {busy === "save" ? "Salvando…" : "Salvar configurações de voz"}
        </Button>
        {busy && busy !== "save" && busy !== "preview" && (
          <p role="status" className="text-sm text-muted-foreground">
            Consultando a ElevenLabs…
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-brand-text">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
