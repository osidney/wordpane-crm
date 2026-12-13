"use client";

import { EvidenceFields, blankEvidence, validEvidence } from "../campaigns/evidence-fields";
import { Upload } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useState } from "react";
import {
  PROBLEM_LABELS,
  readImportFile,
  type ImportProblem,
  type ImportRow,
} from "@/lib/contact-import";
import { formatPhone } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Preview = { valid: ImportRow[]; problems: ImportProblem[]; total: number };
type Result = { added:number; created: number; existing: number; paused: number };

/**
 * Importar una lista que ya existe en otro lado (clientes, miembros de una
 * comunidad, un export de contactos). El archivo se lee en el navegador para
 * enseñar qué va a entrar ANTES de escribir nada: un CSV mal armado se
 * descubre en la vista previa, no con doscientos contactos basura creados.
 */
export function ImportContactsDialog({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [evidence,setEvidence] = useState(blankEvidence);
  const [aiPaused, setAiPaused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function leer(file: File | undefined) {
    setError(null);
    setEvidence(blankEvidence);
    setPreview(null);
    setResult(null);
    if (!file) return;
    setFileName(file.name);
    const read = readImportFile(await file.text());
    if (!read.ok) {
      setError(read.error);
      return;
    }
    setPreview({ valid: read.valid, problems: read.problems, total: read.total });
  }

  async function importar() {
    if (!preview) return;
    setSaving(true);
    setError(null);
    const res = await fetch("/api/contacts/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ contacts: preview.valid, aiPaused, evidence:evidence.confirmed ? evidence : undefined }),
    }).catch(() => null);
    setSaving(false);
    const data = (await res?.json().catch(() => null)) as
      | (Result & { error?: { message?: string } })
      | null;
    if (!res?.ok || !data) {
      setError(data?.error?.message ?? "Não foi possível importar. Verifique a conexão.");
      return;
    }
    setResult({ added:data.added, created: data.created, existing: data.existing, paused: data.paused });
    onImported();
  }

  return (
    <CrmDialog
      title="Importar contatos"
      description="Confira a prévia do CSV antes de importar."
      icon={Upload}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button variant="outline" disabled={saving} onClick={onClose}>
            {result ? "Fechar" : "Cancelar"}
          </Button>
          {!result && (
            <Button
              disabled={(evidence.confirmed && !validEvidence(evidence)) || !preview || preview.valid.length === 0 || saving}
              onClick={() => void importar()}
            >
            {saving
              ? "Importando…"
              : preview && preview.valid.length > 0
                ? `Importar ${preview.valid.length}`
                : "Importar"}
          </Button>
        )}
      </>
    }
  >
      <p className="mb-4 text-xs text-text-3">
        Use um arquivo CSV com uma coluna <strong>nome</strong> e uma coluna{" "}
        <strong>telefone</strong> na primeira linha. Inclua o código do país no telefone (55 para o Brasil). Os contatos existentes serão preservados.
      </p>

      {result ? (
        <div className="space-y-1 rounded-md border border-success-soft bg-success-tint px-3 py-2.5 text-[13px] text-success-text">
          <p>
            <strong>{result.created}</strong>{" "}
            {result.created === 1 ? "novo contato" : "novos contatos"}
            {result.existing > 0 && (
              <>
                {" "}
                · <strong>{result.existing}</strong> já{" "}
                {result.existing === 1 ? "existia" : "existiam"}
              </>
            )}
            .
          </p>
          {result.added > 0 && <p>Novas autorizações de campanha registradas · {result.added}</p>}
          {result.paused > 0 && (
            <p>
              O agente foi desativado para <strong>{result.paused}</strong>.
            </p>
          )}
        </div>
      ) : (
        <>
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            aria-label="Arquivo CSV de contatos"
            onChange={(e) => void leer(e.target.files?.[0])}
            className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-card file:px-3 file:py-1.5 file:text-sm"
          />

          {preview && (
            <div className="mt-4 space-y-3">
              <p className="text-sm">
                <strong>{preview.valid.length}</strong> de {preview.total}{" "}
                linhas de <span className="text-text-3">{fileName}</span>{" "}
                podem ser importadas.
              </p>

              {preview.valid.length > 0 && (
                <ul className="rounded-md border text-xs">
                  {preview.valid.slice(0, 5).map((r) => (
                    <li
                      key={r.phone}
                      className="flex justify-between gap-3 border-b px-3 py-1.5 last:border-b-0"
                    >
                      <span className="truncate">{r.name}</span>
                      <span className="shrink-0 text-text-3">
                        {formatPhone(r.phone)}
                      </span>
                    </li>
                  ))}
                  {preview.valid.length > 5 && (
                    <li className="px-3 py-1.5 text-text-3">
                      … e {preview.valid.length - 5} mais
                    </li>
                  )}
                </ul>
              )}

              {preview.problems.length > 0 && (
                <details className="rounded-md border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
                  <summary className="cursor-pointer">
                    {preview.problems.length}{" "}
                    {preview.problems.length === 1
                      ? "linha será ignorada"
                      : "linhas serão ignoradas"}
                  </summary>
                  <ul className="mt-2 max-h-32 space-y-0.5 overflow-y-auto">
                    {preview.problems.map((p) => (
                      <li key={p.line}>
                        Linha {p.line}
                        {p.name ? ` (${p.name})` : ""}: {PROBLEM_LABELS[p.reason]}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <EvidenceFields value={evidence} change={setEvidence} csv/>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={aiPaused}
                  onChange={(e) => setAiPaused(e.target.checked)}
                  className="mt-0.5 accent-primary"
                />
                <span>
                  Atendimento sem agente
                  <span className="block text-[11px] text-text-3">
                    Selecione esta opção para atender esses clientes manualmente. A preferência também se aplica aos contatos que já existem.
                  </span>
                </span>
              </label>
            </div>
          )}
        </>
      )}

      {error && <p className="mt-3 text-xs text-danger-text">{error}</p>}
    </CrmDialog>
  );
}
