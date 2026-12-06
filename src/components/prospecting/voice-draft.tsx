"use client";

import { useEffect, useState } from "react";
import { Download, Headphones } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export function ProspectingVoiceDraft({ text }: { text: string }) {
  const [preview, setPreview] = useState<{ url: string; text: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function generate() {
    setBusy(true);
    setError("");
    setPreview(undefined);
    try {
      const response = await fetch("/api/prospecting/voice", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error?.message ?? "Não foi possível gerar o áudio.");
      }
      setPreview({ url: URL.createObjectURL(await response.blob()), text });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível gerar o áudio.");
    } finally {
      setBusy(false);
    }
  }

  const ready = preview?.text === text ? preview : undefined;
  return <div className="space-y-2">
    <Button size="sm" type="button" variant="outline" disabled={busy || !text.trim() || text.trim().length > 950}
      onClick={() => void generate()}>
      <Headphones size={16} aria-hidden />{busy ? "Gerando áudio…" : "Preparar áudio da abordagem"}
    </Button>
    {ready && <div className="flex flex-wrap items-center gap-2">
      <audio controls src={ready.url} className="max-w-full" aria-label="Áudio da abordagem" />
      <a href={ready.url} download="abordagem.ogg" className={buttonVariants({ variant: "outline", size: "sm" })}>
        <Download size={15} aria-hidden />Baixar para usar na conversa ou campanha
      </a>
    </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
