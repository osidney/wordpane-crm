"use client";
import { useEffect, useState } from "react";
import { AudioLines } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
export function ManualVoice({
  id,
  text,
  className,
  onSend,
}: {
  id: string;
  text: string;
  className: string;
  onSend: (file: File) => Promise<string | null>;
}) {
  const [open, set] = useState(false),
    [audio, save] = useState<{ url: string; file: File }>(),
    [busy, lock] = useState(false),
    [error, warn] = useState("");
  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio.url);
    },
    [audio],
  );
  function close() {
    set(false);
    save(undefined);
    warn("");
  }
  async function run() {
    lock(true);
    warn("");
    try {
      if (audio) {
        const err = await onSend(audio.file);
        if (err) warn(err);
        else close();
        return;
      }
      const res = await fetch(
        "/api/conversations/" + encodeURIComponent(id) + "/voice",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        },
      );
      if (!res.ok) {
        warn((await res.json()).error?.message || "Falha ao gerar a voz.");
        return;
      }
      const file = new File([await res.blob()], "mensagem.ogg", {
        type: "audio/ogg; codecs=opus",
      });
      save({ file, url: URL.createObjectURL(file) });
    } catch {
      warn("Confira a conexão e o histórico antes de tentar novamente.");
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <button
        className={className}
        type="button"
        title="Transformar em áudio"
        aria-label="Transformar em áudio"
        onClick={() => set(true)}
      >
        <AudioLines size={17} />
      </button>
      {open && (
        <CrmDialog
          icon={AudioLines}
          title="Transformar em áudio"
          busy={busy}
          onClose={close}
          footer={
            <Button
              type="button"
              disabled={busy || text.length > 950}
              onClick={run}
            >
              {busy ? "Aguarde…" : audio ? "Enviar áudio" : "Gerar prévia"}
            </Button>
          }
        >
          <div className="space-y-4 text-sm">
            <p>
              O provedor de voz receberá o texto e poderá cobrar pela geração.
              Ouça antes de enviar.
            </p>
            <p className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-secondary p-3">
              {text}
            </p>
            {text.length > 950 && <p>Use até 950 caracteres.</p>}
            {audio && <audio controls className="w-full" src={audio.url} />}
            {error && <p role="alert">{error}</p>}
          </div>
        </CrmDialog>
      )}
    </>
  );
}
