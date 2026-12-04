"use client";
import { useEffect, useState } from "react";
import { AudioLines, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import type { AudioSettings } from "@/lib/audio/notes";
const path = "/api/settings/ai/audio";
function ModelField({
  title,
  value,
  output,
  onChange,
}: {
  title: string;
  value: string;
  output: "transcription" | "text";
  onChange: (id: string) => void;
}) {
  const [models, setModels] = useState<
    { id: string; nombre: string | null }[] | null
  >(null);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [query, setQuery] = useState("");
  async function search() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(path + "/models?output=" + output);
      const data = await response.json();
      if (!response.ok)
        throw Error(
          data.error?.message || "Não foi possível buscar os modelos.",
        );
      setModels(data.models);
      setQuery("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  const term = query.trim().toLowerCase();
  const filtered = models?.filter((m) =>
    (m.id + " " + (m.nombre || "")).toLowerCase().includes(term),
  );
  return (
    <div role="group" aria-label={title} className="space-y-2">
      <label htmlFor={"audio-model-" + output} className="block text-sm">
        {title}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={"audio-model-" + output}
          required
          className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          disabled={loading}
          onClick={() => void search()}
        >
          <Search size={15} />
          {loading ? "Buscando…" : "Buscar modelos"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      {models && (
        <div className="space-y-2 rounded-lg border p-2">
          <input
            autoFocus
            aria-label={"Filtrar " + title.toLowerCase()}
            placeholder="Filtrar por nome ou identificador"
            className="w-full rounded-md border bg-background px-2 py-1.5 text-sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="max-h-48 overflow-auto">
            {filtered?.map((m) => (
              <button
                type="button"
                key={m.id}
                className="block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted focus:bg-muted"
                onClick={() => {
                  onChange(m.id);
                  setModels(null);
                }}
              >
                <strong>{m.nombre || m.id}</strong>
                {m.nombre && (
                  <small className="block text-muted-foreground">{m.id}</small>
                )}
              </button>
            ))}
            {!filtered?.length && (
              <p role="status" className="p-2 text-sm">
                Nenhum modelo encontrado.
              </p>
            )}
          </div>
          <button
            type="button"
            className="text-sm underline"
            onClick={() => setModels(null)}
          >
            Fechar lista
          </button>
        </div>
      )}
    </div>
  );
}
export function AudioNoteSettings() {
  const [settings, setSettings] = useState<AudioSettings | null>(null),
    [notice, setNotice] = useState(""),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fetch(path, { signal: c.signal })
      .then(async (r) => {
        if (!r.ok)
          throw Error("Não foi possível carregar as preferências de áudio.");
        setSettings(await r.json());
      })
      .catch((e) => {
        if (!c.signal.aborted) setNotice(e.message);
      });
    return () => c.abort();
  }, []);
  async function save() {
    setSaving(true);
    setNotice("");
    try {
      const r = await fetch(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error?.message || "Falha ao salvar.");
      setSettings(d);
      setNotice("Preferências de áudio salvas.");
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AudioLines size={20} /> Áudios recebidos
        </CardTitle>
        <CardDescription>
          A OpenRouter processa os novos áudios e a equipe vê o resultado em uma
          nota interna abaixo de cada mensagem.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {settings && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {(
              [
                {
                  flag: "transcript",
                  model: "speechModel",
                  label: "Exibir transcrição",
                  title: "Modelo de transcrição",
                },
                {
                  flag: "summary",
                  model: "summaryModel",
                  label: "Gerar resumo",
                  title: "Modelo de resumo",
                },
              ] as const
            ).map(({ flag, model, label, title }) => (
              <div key={flag} className="rounded-xl border p-4 space-y-3">
                <label className="flex gap-2 items-center font-medium">
                  <input
                    type="checkbox"
                    checked={settings[flag]}
                    onChange={(e) =>
                      setSettings({ ...settings, [flag]: e.target.checked })
                    }
                  />
                  {label}
                </label>
                <ModelField
                  title={title}
                  value={settings[model]}
                  output={flag === "transcript" ? "transcription" : "text"}
                  onChange={(id) => setSettings({ ...settings, [model]: id })}
                />
              </div>
            ))}
            <p className="text-xs text-text-3">
              Ao ativar apenas o resumo, o áudio também é transcrito para
              produzi-lo. Só o resumo aparece na conversa. O uso é cobrado na
              sua conta OpenRouter.
            </p>
            <Button type="submit" disabled={saving}>
              Salvar preferências de áudio
            </Button>
          </form>
        )}
        {notice && (
          <p role="status" className="mt-2 text-sm">
            {notice}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
