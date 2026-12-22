"use client";
import { useEffect, useState, useRef } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
type Asset = { id: string; name: string; kind: string; mime: string };
const endpoint = "/api/instagram/automation-files";
export function InstagramFilePicker({
  value,
  onChange,
  disabled,
  asLink,
  onModeChange,
  onFileName,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  asLink?: boolean;
  onFileName?: (id: string, label: string) => void;
  onModeChange?: (v: boolean) => void;
}) {
  const [files, setFiles] = useState<Asset[]>([]),
    [q, search] = useState(""),
    [more, setMore] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const ac = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          endpoint + "?" + new URLSearchParams({ q, id: value }),
          { signal: ac.signal },
        );
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!ac.signal.aborted) {
          setFiles(data.files);
          setMore(data.more);
        }
      } catch {
        if (!ac.signal.aborted)
          setError("Não foi possível carregar os arquivos.");
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [q, value]);
  async function upload(f: File) {
    if (f.size > 16 * 1024 * 1024) {
      setError("Use até 16 MB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        endpoint + "?name=" + encodeURIComponent(f.name),
        { method: "POST", body: f },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error.message);
        return;
      }
      search("");
      setFiles((items) => [data, ...items]);
      onChange(data.id);
    } catch {
      setError("Não foi possível enviar o arquivo.");
    } finally {
      setBusy(false);
    }
  }
  const selected = files.find((f) => f.id === value);
  useEffect(() => {
    if (selected) onFileName?.(selected.id, selected.name);
  }, [selected, onFileName]);
  const force =
    selected?.kind === "document" && selected.mime !== "application/pdf";
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2 text-sm">
      <Input
        aria-label="Buscar arquivo na biblioteca"
        placeholder="Buscar arquivo na biblioteca"
        value={q}
        onChange={(e) => search(e.target.value)}
        disabled={disabled || busy}
      />
      <select
        aria-label="Arquivo da automação"
        className="min-h-10 w-full min-w-0 rounded-xl border bg-background px-2"
        required
        value={value}
        disabled={disabled || busy}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Escolha um arquivo</option>
        {value && !selected && (
          <option value={value}>Verifique o arquivo selecionado</option>
        )}
        {files.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      {more && <small>Exibindo 50 resultados. Refine a busca.</small>}
      <input
        hidden
        className="hidden"
        type="file"
        ref={file}
        accept=".pdf,.jpg,.jpeg,.png,.webp,.mp3,.mp4,.doc,.docx,.zip"
        disabled={disabled || busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={disabled || busy}
        onClick={() => file.current?.click()}
      >
        <Upload size={16} />
        {busy ? "Enviando…" : "Adicionar arquivo"}
      </Button>
      <small>
        Até 16 MB · PDF, JPG, PNG, WebP, MP3 ou MP4. DOC, DOCX e ZIP somente por
        link. Use apenas materiais de divulgação.
      </small>
      {selected && (
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1 size-4 shrink-0 accent-primary"
            checked={!!asLink || force}
            disabled={disabled || force}
            onChange={(e) => onModeChange?.(e.target.checked)}
          />
          Enviar por link de download válido por 7 dias
        </label>
      )}
      {selected && !force && !asLink && (
        <small>
          A entrega como anexo depende da rede. Para garantir acesso por URL,
          escolha o link.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
