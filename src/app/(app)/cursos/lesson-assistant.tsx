import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Lesson } from "@/lib/academy";
import { field, muted, stack } from "./shared";
export function LessonAssistant({
  lesson,
  set,
}: {
  lesson: Lesson;
  set: React.Dispatch<React.SetStateAction<Lesson>>;
}) {
  const [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [draft, show] = useState<{
      title: string;
      description: string;
      source: string;
    }>();
  const [audio, choose] = useState<File>(),
    [recording, record] = useState(false);
  async function transcribe() {
    if (!audio || busy || recording) return;
    record(true);
    warn("");
    try {
      const res = await fetch("/api/academy/assistant", {
        method: "POST",
        body: audio,
      });
      const data = await res.json();
      if (res.ok) {
        set((prev) => ({ ...prev, transcript: data.transcript }));
        choose(undefined);
      } else
        warn(
          typeof data.error === "string"
            ? data.error
            : "Não foi possível transcrever o áudio.",
        );
    } catch {
      warn("Envio interrompido. Confira a transcrição antes de repetir.");
    } finally {
      record(false);
    }
  }
  const { title, description, transcript = "" } = lesson;
  const source = JSON.stringify({ title, description, transcript });
  async function create() {
    wait(true);
    warn("");
    show(undefined);
    try {
      const res = await fetch("/api/academy/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: source,
      });
      const result = await res.json();
      if (res.ok)
        show({
          source,
          title: result.title,
          description:
            result.description +
            "\n\nExercícios\n" +
            result.exercises
              .map((s: string, i: number) => i + 1 + ". " + s)
              .join("\n"),
        });
      else
        warn(
          typeof result.error === "string"
            ? result.error
            : "Revise os dados da aula e tente novamente.",
        );
    } catch {
      warn("Não foi possível consultar a IA.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="rounded-xl border p-3">
      <summary className="cursor-pointer font-semibold">
        Transcrição e criação com IA
      </summary>
      <div className={stack + " mt-3"}>
        <label>
          Transcrição da aula
          <textarea
            className={field}
            rows={5}
            disabled={recording}
            maxLength={60000}
            placeholder="00:12 Introdução ao curso"
            value={transcript}
            onChange={(e) => set({ ...lesson, transcript: e.target.value })}
          />
        </label>
        <p className={muted}>
          Cole texto ou importe legendas SRT, VTT ou TXT. Use mm:ss no início de
          cada trecho para permitir a navegação. O texto ficará disponível aos
          alunos e ao tutor.
        </p>
        <label>
          Importar transcrição
          <input
            type="file"
            accept=".txt,.srt,.vtt"
            className="block w-full min-w-0 py-2 text-sm"
            disabled={recording || !!transcript}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 240000) throw Error();
                const text = await file.text();
                if (text.length > 60000 || text.includes("\0")) throw Error();
                set((prev) => ({ ...prev, transcript: text }));
                warn("");
              } catch {
                warn("Use legendas UTF-8 de até 60 mil caracteres.");
              }
            }}
          />
        </label>
        {transcript && (
          <small>Para importar outro arquivo, limpe a transcrição.</small>
        )}
        {!transcript && (
          <>
            <label>
              Áudio da aula
              <input
                className="block w-full min-w-0 py-2 text-sm"
                type="file"
                accept="audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm"
                disabled={recording}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (
                    !file ||
                    !file.type.startsWith("audio/") ||
                    file.size > 20971520
                  ) {
                    choose(undefined);
                    warn("Escolha um áudio de até 20 MB.");
                    return;
                  }
                  choose(file);
                  warn("");
                }}
              />
            </label>
            <small>
              Somente o arquivo escolhido será enviado ao provedor de
              transcrição. Até 20 MB. O serviço pode gerar custos e o texto pode
              vir sem marcações de tempo.
            </small>
            <Button
              type="button"
              variant="outline"
              disabled={busy || recording || !audio}
              onClick={transcribe}
            >
              {recording ? "Transcrevendo…" : "Transcrever áudio"}
            </Button>
          </>
        )}
        <p className={muted}>
          O título, a descrição e a transcrição serão enviados ao provedor de IA
          configurado. Pode haver custos. Revise a proposta antes de aplicar.
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={create}
          disabled={
            busy || recording || !(title + description + transcript).trim()
          }
        >
          <Sparkles size={16} />
          {busy ? "Criando…" : "Criar aula e exercícios"}
        </Button>
        {error && <p role="alert">{error}</p>}
        {draft && (
          <div className={stack + " rounded-xl border p-3"}>
            <strong>{draft.title}</strong>
            <p className="max-h-56 overflow-auto whitespace-pre-wrap break-words text-sm">
              {draft.description}
            </p>
            {draft.source !== source ? (
              <p>O conteúdo mudou. Gere outra proposta.</p>
            ) : (
              <Button
                type="button"
                onClick={() => {
                  set({
                    ...lesson,
                    title: draft.title,
                    description: draft.description,
                  });
                  show(undefined);
                }}
              >
                Substituir título e descrição
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => show(undefined)}
            >
              Descartar proposta
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}
