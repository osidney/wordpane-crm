"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { FileText, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  documentSchema,
  pdfLimit,
  type AgentDocument,
} from "@/lib/agent-document";

export function FlowDocument({
  value,
  change,
  allowed,
}: {
  value?: AgentDocument;
  allowed: boolean;
  change: (value?: AgentDocument) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef<typeof change | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    latest.current = allowed ? change : null;
    return () => {
      latest.current = null;
    };
  }, [allowed, change]);

  async function upload(file: File) {
    setError("");
    if (!file.name.toLowerCase().endsWith(".pdf") || file.size > pdfLimit) {
      setError("Escolha um PDF de até 5 MB.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(
        "/api/agent/documents?name=" +
          encodeURIComponent(file.name.normalize("NFC")),
        {
          method: "POST",
          headers: { "Content-Type": "application/pdf" },
          body: file,
        },
      );
      const data = await res.json();
      if (!res.ok)
        setError(data.error?.message ?? "Falha ao anexar o documento.");
      else latest.current?.(documentSchema.parse(data));
    } catch {
      setError("Não foi possível anexar o PDF. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2 rounded-xl border bg-subtle p-3 text-xs">
      <strong className="flex items-center gap-2">
        <FileText size={15} />
        Documento para revisão
      </strong>
      {value && <span className="break-all">{value.name}</span>}
      <p className="text-muted-foreground">
        {allowed
          ? "WhatsApp · PDF de até 5 MB. O atendente precisa aprovar o envio na conversa. Use uma resposta simples, sem espera."
          : "Ative Sugerir PDF com aprovação humana no perfil e nas ferramentas do bloco."}
      </p>
      <input
        hidden
        type="file"
        ref={picker}
        accept=".pdf,application/pdf"
        aria-label="Escolher PDF"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      <div className="flex flex-wrap justify-end gap-1">
        {value && (
          <Button
            type="button"
            disabled={busy}
            variant="ghost"
            size="sm"
            onClick={() => {
              change();
              setError("");
            }}
          >
            Remover PDF
          </Button>
        )}
        {allowed && (
          <Button
            type="button"
            disabled={busy}
            variant="outline"
            size="sm"
            onClick={() => picker.current?.click()}
          >
            <Paperclip size={14} />
            {busy ? "Anexando…" : value ? "Trocar PDF" : "Anexar PDF"}
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
