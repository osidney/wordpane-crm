"use client";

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
      latest.current.onChange({ ...latest.current.value, assetId: result.assetId, fileName: result.fileName });
    } catch (err) {
      if (!request.signal.aborted) setError(err instanceof Error ? err.message : "Falha ao carregar o arquivo.");
    } finally {
      if (!request.signal.aborted) setUploading(false);
    }
  }

  return <>
    <label>Imagem ou PDF
      <input type="file" disabled={uploading} accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ""; }} />
    </label>
    <small role="status">{uploading ? "Carregando arquivo…" : value.fileName || "JPEG, PNG ou WebP até 5 MB. PDF até 16 MB."}</small>
    {error && <p role="alert">{error}</p>}
    <label>Legenda (opcional)
      <textarea rows={2} maxLength={950} value={value.caption}
        onChange={(e) => onChange({ ...value, caption: e.target.value })} />
    </label>
  </>;
}
