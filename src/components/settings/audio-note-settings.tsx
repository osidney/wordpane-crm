"use client";
import { useEffect, useState } from "react";
import { AudioLines } from "lucide-react";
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
                <label className="block text-sm">
                  {title}
                  <input
                    required
                    className="mt-1 w-full rounded-lg border bg-background px-3 py-2"
                    value={settings[model]}
                    onChange={(e) =>
                      setSettings({ ...settings, [model]: e.target.value })
                    }
                  />
                </label>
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
