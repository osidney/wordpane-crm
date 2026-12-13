"use client";

import { campaignVariables } from "@/lib/campaign-variables";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { useEffect, useRef, useState } from "react";
import type { Content } from "@/lib/wa-campaign";

type Media = Extract<Content, { kind: "media" }>;

export function CampaignMediaField({ value, onChange }: { value: Media; onChange: (v: Media) => void }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const latest = useRef({ value, onChange });
  useEffect(() => { latest.current = { value, onChange }; }, [value, onChange]);
  useEffect(() => () => controller.current?.abort(), []);

  async function upload(file: File) {
    const request = new AbortController();
    controller.current = request;
    setError("");
    setUploading(true);
    if (value.assetId) onChange({ ...value, assetId: "", fileName: "" });
    try {
      const res = await fetch("/api/campaigns/media?name=" + encodeURIComponent(file.name), {
        method: "POST", body: file, signal: request.signal,
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error?.message || "Não foi possível carregar o arquivo.");
      latest.current.onChange({ ...latest.current.value, assetId: result.assetId, fileName: result.fileName, ...(result.kind === "audio" ? { caption: "" } : {}) });
    } catch (err) {
      if (!request.signal.aborted) setError(err instanceof Error ? err.message : "Falha ao carregar o arquivo.");
    } finally {
      if (!request.signal.aborted) setUploading(false);
    }
  }

  return <>
    <label>Imagem, PDF ou áudio
      <input type="file" disabled={uploading} accept="image/jpeg,image/png,image/webp,application/pdf,audio/ogg,.ogg"
        onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ""; }} />
    </label>
    <small role="status">{uploading ? "Carregando arquivo…" : value.fileName || "JPEG, PNG ou WebP até 5 MB. PDF ou Ogg/Opus até 16 MB."}</small>
    {error && <p role="alert">{error}</p>}
    {!value.fileName.toLowerCase().endsWith(".ogg") && (
      <WhatsAppTextarea variables={campaignVariables} label="Legenda (opcional)" rows={2} maxLength={950}
        value={value.caption} onValueChange={caption => onChange({ ...value, caption })} />
    )}
  </>;
}
