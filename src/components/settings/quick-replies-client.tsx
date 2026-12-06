"use client";

import { useCallback, useEffect, useState } from "react";
import { MessageSquareText, Pencil, Plus, Trash2, Zap } from "lucide-react";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { CustomizationHeading } from "./customization-heading";
import styles from "./customization.module.css";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  normalizarAtajo,
  TEXTO_MAX,
  type RespuestaRapida,
} from "@/lib/respuestas-rapidas";

/**
 * 049 — Ajustes → Respuestas rápidas. Las crea y edita quien configura; las
 * usa todo el equipo escribiendo `/atajo` en el compositor de la Bandeja.
 */
export function QuickRepliesClient() {
  const [lista, setLista] = useState<RespuestaRapida[] | null>(null);
  const [puedeEditar, setPuedeEditar] = useState(false);
  // `null` = cerrado; `""` = creando una nueva; un id = editando esa.
  const [editando, setEditando] = useState<string | null>(null);
  const [atajo, setAtajo] = useState("");
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const res = await fetch("/api/quick-replies").catch(() => null);
    if (!res?.ok) return;
    const d = (await res.json()) as { respuestas: RespuestaRapida[]; puedeEditar: boolean };
    setLista(d.respuestas);
    setPuedeEditar(d.puedeEditar);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function abrir(r: RespuestaRapida | null) {
    setEditando(r?.id ?? "");
    setAtajo(r?.atajo ?? "");
    setTexto(r?.texto ?? "");
    setError(null);
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    const nueva = editando === "";
    const res = await fetch(nueva ? "/api/quick-replies" : `/api/quick-replies/${editando}`, {
      method: nueva ? "POST" : "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ atajo, texto }),
    }).catch(() => null);
    setGuardando(false);
    if (!res?.ok) {
      const d = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(d?.error?.message ?? "Não foi possível salvar. Verifique a conexão.");
      return;
    }
    setEditando(null);
    void cargar();
  }

  const [deleting, setDeleting] = useState<RespuestaRapida | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function borrar(r: RespuestaRapida) {
    setDeleteBusy(true);
    setDeleteError("");
    try {
      const response = await fetch(`/api/quick-replies/${r.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error?.message || "Não foi possível excluir a resposta.");
      setDeleting(null);
      await cargar();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Não foi possível excluir a resposta.");
    } finally {
      setDeleteBusy(false);
    }
  }

  const atajoFinal = normalizarAtajo(atajo);

  return (
    <div className={styles.page}>
      <PageHeader variant="featured" icon={Zap} title="Respostas rápidas"
        description="Cadastre mensagens reutilizáveis para a equipe usar na Caixa de entrada." />
      <section className={styles.panel}>
        <CustomizationHeading icon={MessageSquareText} title="Biblioteca de respostas" actions={puedeEditar && editando === null ? (
          <Button size="sm" onClick={() => abrir(null)}><Plus size={16} aria-hidden /> Nova resposta</Button>
        ) : undefined} />
        <div className={styles.body}>
          <p className={styles.hint}>
            Na conversa, digite <code>/</code> e o atalho para inserir a resposta e revisá-la antes de enviar.
            Use <code>{"{nome}"}</code> para inserir o primeiro nome do cliente.
            Fora da janela de 24 horas do WhatsApp oficial, use um modelo aprovado.
          </p>
          {lista === null ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : lista.length === 0 && editando === null ? (
            <p className="text-sm text-text-2">Nenhuma resposta rápida cadastrada.</p>
          ) : (
            <ul className={styles.records}>
              {lista.map((r) => (
                <li key={r.id} className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="mb-1 w-fit rounded-md bg-brand-tint px-2 py-0.5 font-mono text-[13px] font-semibold text-brand-text">/{r.atajo}</p>
                    <p className="whitespace-pre-wrap break-words text-sm text-text-2">{r.texto}</p>
                  </div>
                  {puedeEditar && (
                    <span className="flex shrink-0 items-center gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Editar /${r.atajo}`} onClick={() => abrir(r)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Excluir /${r.atajo}`} onClick={() => { setDeleteError(""); setDeleting(r); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

        </div>
      </section>
      {editando !== null && (
        <section className={styles.panel} data-testid="form-respuesta">
          <CustomizationHeading icon={Pencil} title={editando ? "Editar resposta" : "Nova resposta"} />
          <div className={styles.body}>
              <div className="space-y-1.5">
                <Label htmlFor="qr-atajo">Atalho</Label>
                <Input
                  id="qr-atajo"
                  value={atajo}
                  onChange={(e) => setAtajo(e.target.value)}
                  placeholder="horario"
                  maxLength={40}
                  autoFocus
                />
                <p className="text-xs text-text-3">
                  Formato do atalho <span className="font-mono">/{atajoFinal || "atajo"}</span>: letras, números, hífen ou sublinhado, sem espaços.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qr-texto">Texto</Label>
                <Textarea
                  id="qr-texto"
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  rows={4}
                  maxLength={TEXTO_MAX}
                  placeholder="Atendemos de segunda a sábado, das 8h às 19h."
                />
              </div>
              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button size="sm" disabled={guardando || !atajoFinal || !texto.trim()} onClick={() => void guardar()}>
                  {guardando ? "Salvando…" : "Salvar"}
                </Button>
                <Button size="sm" variant="outline" disabled={guardando} onClick={() => setEditando(null)}>
                  Cancelar
                </Button>
              </div>
          </div>
        </section>
      )}
      {deleting && <ConfirmActionDialog title="Excluir resposta rápida?" icon={Trash2}
        confirmLabel="Excluir resposta" pendingLabel="Excluindo…" busy={deleteBusy} error={deleteError}
        onClose={() => setDeleting(null)} onConfirm={() => void borrar(deleting)}>
        O atalho <strong>/{deleting.atajo}</strong> deixará de aparecer na biblioteca da equipe.
      </ConfirmActionDialog>}
    </div>
  );
}
