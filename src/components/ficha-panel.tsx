"use client";

import { useEffect, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fichaEntries, fichaLabel, fichaValueText, parseFichaValue } from "@/lib/ficha";
import type { FichaDto, FichaValue } from "@/lib/types";

export const CONTACT_ATTENDANCE_TITLE = "Informações do atendimento";

export async function updateContactFicha(
  contactId: string,
  patch: Record<string, FichaValue | null>,
): Promise<FichaDto> {
  const response = await fetch("/api/contacts/" + encodeURIComponent(contactId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ficha: patch }),
  });
  if (!response.ok) throw new Error("Não foi possível salvar os dados do atendimento.");
  const data = await response.json();
  return data.contact.ficha ?? {};
}

export function ContactAttendanceFields({
  contactId,
  onUpdated,
}: {
  contactId: string;
  onUpdated?: (ficha: FichaDto) => void;
}) {
  const [ficha, setFicha] = useState<FichaDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/contacts/" + encodeURIComponent(contactId), {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) {
          setFicha(data.contact.ficha ?? {});
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [contactId, attempt]);

  if (failed) {
    return (
      <div className="space-y-2 text-sm">
        <p role="alert">Não foi possível carregar os dados do atendimento.</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setFailed(false);
            setAttempt((value) => value + 1);
          }}
        >
          Tentar novamente
        </Button>
      </div>
    );
  }
  if (!ficha) return <p role="status" className="text-sm text-text-3">Carregando informações do atendimento…</p>;

  return (
    <FichaPanel
      title={CONTACT_ATTENDANCE_TITLE}
      ficha={ficha}
      onSave={async (patch) => {
        const updated = await updateContactFicha(contactId, patch);
        setFicha(updated);
        onUpdated?.(updated);
      }}
    />
  );
}


/**
 * Lo que se sabe del lead, donde se trabaja la conversación.
 *
 * Existe porque `PUT /api/bot/ficha` ya deja al agente guardar lo que
 * averigua: sin esta pantalla, eso era un cajón que se llenaba y no se abría.
 *
 * Se puede corregir a mano. Un dato equivocado que el dueño ve pero no puede
 * arreglar es peor que no tenerlo: enseña a desconfiar de toda la ficha.
 */
export function FichaPanel({
  ficha,
  onSave,
  className,
  title,
}: {
  ficha: FichaDto;
  /** Parche: solo lo que cambia. `null` borra la clave. */
  onSave: (patch: Record<string, FichaValue | null>) => Promise<void>;
  className?: string;
  title?: string;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const [borrador, setBorrador] = useState("");
  const [agregando, setAgregando] = useState(false);
  const [claveNueva, setClaveNueva] = useState("");
  const [valorNuevo, setValorNuevo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(false);

  const entradas = fichaEntries(ficha);

  async function guardar(patch: Record<string, FichaValue | null>) {
    if (guardando) return false;
    setGuardando(true);
    setError(false);
    try {
      await onSave(patch);
      return true;
    } catch {
      setError(true);
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarEdicion(clave: string) {
    const valor = parseFichaValue(borrador, ficha[clave]);
    // Um campo vazio não remove o dado. A remoção tem uma ação própria.
    if (valor === "" || valor === ficha[clave] || (await guardar({ [clave]: valor }))) {
      setEditando(null);
    }
  }

  async function agregar() {
    const clave = claveNueva.trim();
    const valor = valorNuevo.trim();
    if (!clave || !valor || !(await guardar({ [clave]: valor }))) return;
    setAgregando(false);
    setClaveNueva("");
    setValorNuevo("");
  }

  return (
    <section className={className}>
      <div className="mb-2 flex items-center justify-between">
        <h4 className="kicker">{title ?? "Ficha"}</h4>
        {!agregando && (
          <button
            onClick={() => setAgregando(true)}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-sm text-text-3 hover:bg-accent hover:text-foreground"
          >
            <Plus className="h-3 w-3" />
            {title ? "Adicionar dado" : "Adicionar"}
          </button>
        )}
      </div>

      {error && <p role="alert" className="mb-2 text-xs text-danger-text">Não foi possível salvar. Tente novamente.</p>}

      {entradas.length === 0 && !agregando && (
        <p className="text-sm leading-relaxed text-text-3">
          Adicione informações do contato, como o serviço de interesse. Os dados registrados pelo agente também aparecem aqui.
        </p>
      )}

      {entradas.length > 0 && (
        <dl className="space-y-1.5">
          {entradas.map(([clave, valor]) => (
            <div key={clave} className="group flex items-start gap-2 text-sm">
              <dt className="w-[38%] shrink-0 pt-1 text-text-3">
                {fichaLabel(clave)}
              </dt>
              <dd className="flex min-w-0 flex-1 items-start gap-1">
                {editando === clave ? (
                  <>
                    <Input
                      autoFocus
                      value={borrador}
                      onChange={(e) => setBorrador(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void confirmarEdicion(clave);
                        if (e.key === "Escape") setEditando(null);
                      }}
                      className="h-9 text-[0.9375rem]"
                      aria-label={`Valor de ${fichaLabel(clave)}`}
                    />
                    <button
                      onClick={() => void confirmarEdicion(clave)}
                      aria-label="Salvar"
                      className="rounded p-1 text-text-3 hover:bg-accent hover:text-foreground"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setEditando(null)}
                      aria-label="Cancelar"
                      className="rounded p-1 text-text-3 hover:bg-accent hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => {
                        setEditando(clave);
                        setBorrador(fichaValueText(valor));
                      }}
                      className="min-w-0 flex-1 break-words rounded px-1 py-1 text-left hover:bg-accent"
                      aria-label={`Editar ${fichaLabel(clave)}`}
                    >
                      {fichaValueText(valor)}
                    </button>
                    <span className="flex opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <button
                        onClick={() => setEditando(clave)}
                        aria-label={`Editar ${fichaLabel(clave)}`}
                        className="rounded p-1 text-text-3 hover:bg-accent hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        disabled={guardando}
                        onClick={() => void guardar({ [clave]: null })}
                        aria-label={`Remover ${fichaLabel(clave)}`}
                        className="rounded p-1 text-text-3 hover:bg-accent hover:text-danger"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {agregando && (
        <div className="mt-2 space-y-1.5">
          <Input
            autoFocus
            value={claveNueva}
            onChange={(e) => setClaveNueva(e.target.value)}
            placeholder="Qual informação? Ex.: orçamento"
            className="h-9 text-[0.9375rem]"
            aria-label="Nome do campo"
          />
          <Input
            value={valorNuevo}
            onChange={(e) => setValorNuevo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void agregar();
              if (e.key === "Escape") setAgregando(false);
            }}
            placeholder="Valor"
            className="h-9 text-[0.9375rem]"
            aria-label="Valor do campo"
          />
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              disabled={!claveNueva.trim() || !valorNuevo.trim() || guardando}
              onClick={() => void agregar()}
            >
              Adicionar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setAgregando(false);
                setClaveNueva("");
                setValorNuevo("");
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
