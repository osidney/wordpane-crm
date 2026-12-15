"use client";
import { useState } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";

export type SourceDraft = {
  name: string;
  body: string;
  truncated: boolean;
  ocr: { page: number; confidence: number }[];
  review: boolean;
};
export async function importDraft(source: File | string): Promise<SourceDraft> {
  const site = typeof source === "string";
  const name = (site ? source : source.name).trim();
  if (!name || name.length > 160 || (!site && source.size > 5000000))
    throw Error("Use uma fonte de até 5 MB e um nome de até 160 caracteres.");
  const kind = site ? "site" : name.split(".").pop()?.toLowerCase();
  const response = await fetch(
    "/api/agent/team/source?kind=" + encodeURIComponent(kind || ""),
    { method: "POST", body: source },
  );
  const result = await response.json();
  if (!response.ok)
    throw Error(result.error?.message || "Não foi possível ler a fonte.");
  return { name, ...result };
}

export function SourcePreview({
  source,
  onApply,
  onCancel,
}: {
  source: SourceDraft;
  onApply: (doc: { name: string; body: string }) => void;
  onCancel: () => void;
}) {
  const [body, write] = useState(source.body);
  const [reviewed, confirm] = useState(false);
  return (
    <CrmDialog
      title="Revisar fonte"
      description={source.name}
      icon={FileText}
      wide
      onClose={onCancel}
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            disabled={!body.trim() || (source.review && !reviewed)}
            onClick={() => onApply({ name: source.name, body: body.trim() })}
          >
            Aplicar ao rascunho
          </Button>
        </>
      }
    >
      <div className="grid gap-3 text-sm">
        {source.ocr.length > 0 && (
          <>
            <p className="font-semibold">
              Confiança na leitura das páginas digitalizadas
            </p>
            <div className="flex flex-wrap gap-2">
              {source.ocr.map(({ page, confidence }) => (
                <span
                  key={page}
                  className={
                    "rounded-lg px-2 py-1 text-xs font-semibold " +
                    (confidence < 80
                      ? "bg-amber-100 text-amber-900"
                      : "bg-brand-tint text-brand-text")
                  }
                >
                  Pág. {page} · {confidence}%
                  {confidence < 80 ? " · Revisar" : ""}
                </span>
              ))}
            </div>
          </>
        )}
        {source.truncated && (
          <p role="alert">
            A prévia foi limitada a 60 páginas e 30 mil caracteres. Divida a
            fonte para incluir o restante.
          </p>
        )}
        <label>
          Texto da fonte
          <textarea
            className="mt-2 block w-full rounded-xl border bg-background p-3 text-sm"
            value={body}
            rows={12}
            maxLength={30000}
            onChange={(e) => {
              write(e.target.value);
              confirm(false);
            }}
          />
        </label>
        <p className="text-xs text-text-2">
          Confira nomes, valores, prazos e dados privados antes de aplicar.
        </p>
        {source.review && (
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={reviewed}
              onChange={(e) => confirm(e.target.checked)}
            />
            Revisei o conteúdo e confirmo a importação desta prévia.
          </label>
        )}
      </div>
    </CrmDialog>
  );
}
