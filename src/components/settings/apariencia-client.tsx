"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Image as ImageIcon, Palette, Type } from "lucide-react";
import { CustomizationHeading } from "./customization-heading";
import styles from "./customization.module.css";
import { Button } from "@/components/ui/button";
import { guardarAparienciaPropia, pintarApariencia } from "@/components/theme-toggle";
import {
  cssDePropio,
  DENSIDADES,
  FUNDOS_CONVERSA,
  LETRAS,
  TAMANOS,
  TEMA_IDS,
  TEMAS,
  temaPropio,
  tokensMiniatura,
  type Apariencia,
  type DensidadId,
  type FundoConversa,
  type LetraId,
  type TamanoId,
} from "@/lib/temas";
import { cn } from "@/lib/utils";

const PROPIO_INICIAL = { fondo: "#ffffff", texto: "#1b1430", marco: "#d9c8ff" };

/**
 * 062 · D7 (enmienda) — Ajustes → Apariencia. Cada cambio se pinta y se
 * guarda al momento para esta persona (cookie), sin botón. Quien configura
 * puede además aplicarlo a todo el equipo (`metadata.apariencia`).
 */
export function AparienciaClient({
  inicial,
  propia: propiaInicial,
  delNegocio,
  puedeConfigurar,
  view,
}: {
  inicial: Apariencia;
  propia: boolean;
  delNegocio: Apariencia | null;
  puedeConfigurar: boolean;
  view: "geral" | "fundos";
}) {
  const router = useRouter();
  const [a, setA] = useState<Apariencia>(inicial);
  const [colores, setColores] = useState(inicial.propio ?? PROPIO_INICIAL);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [propia, setPropia] = useState(propiaInicial);
  // Solo se guarda lo que la persona cambia, no lo que la página trae al abrir.
  const tocado = useRef(false);
  const cambiar = (f: (x: Apariencia) => Apariencia) => {
    tocado.current = true;
    setAviso(null);
    setA(f);
  };
  const propio = useMemo(() => temaPropio(colores), [colores]);

  // Lo elegido se ve ya, en toda la app, aunque no se haya guardado.
  useEffect(() => {
    const efectiva: Apariencia = a.tema === "propio" ? { ...a, propio: colores } : a;
    if (efectiva.tema === "propio" && !propio.ok) return;
    pintarApariencia(efectiva);
    if (tocado.current) {
      guardarAparienciaPropia(efectiva);
      setPropia(true);
    }
    const estilo = document.getElementById("wordpanecrm-temas-vivo") ?? document.head.appendChild(Object.assign(document.createElement("style"), { id: "wordpanecrm-temas-vivo" }));
    estilo.textContent = cssDePropio(efectiva);
  }, [a, colores, propio.ok]);

  const efectiva = (): Apariencia | null => {
    if (a.tema !== "propio") return { ...a, propio: undefined };
    return propio.ok ? { ...a, propio: colores } : null;
  };

  function usarLaDelNegocio() {
    guardarAparienciaPropia(null);
    setAviso("A aparência da equipe está em uso.");
    router.refresh();
    setTimeout(() => window.location.reload(), 50);
  }

  async function guardarDelNegocio() {
    const e = efectiva();
    if (!e) return;
    setGuardando(true);
    setError(null);
    const res = await fetch("/api/settings/appearance", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(e),
    }).catch(() => null);
    setGuardando(false);
    if (!res?.ok) {
      const d = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(d?.error?.message ?? "Não foi possível salvar. Verifique a conexão.");
      return;
    }
    setAviso("Aparência aplicada à equipe. Ela será usada por quem ainda não escolheu uma própria.");
    router.refresh();
  }

  return (
    <div className={styles.stack}>
      {view === "geral" ? <>
      <section className={styles.panel}>
        <CustomizationHeading icon={Palette} title="Tema" description="Escolha as cores e o fundo da interface." />
        <div className={styles.body}>
          <div role="radiogroup" aria-label="Tema" className={styles.settingsGrid}>
            {[...TEMA_IDS, "propio" as const].map((id) => {
              const activo = a.tema === id;
              const nombre = id === "propio" ? "Personalizado" : TEMAS[id].nombre;
              const t = tokensMiniatura(id === "propio" ? { tema: "propio", propio: colores } : { tema: id });
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  aria-label={nombre}
                  data-tema-opcion={id}
                  onClick={() => cambiar((x) => ({ ...x, tema: id }))}
                  className={cn(
                    "group rounded-2xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    activo ? "border-brand ring-2 ring-brand-soft" : "border-border hover:border-border-strong"
                  )}
                >
                  <Miniatura t={t} />
                  <span className="mt-2 flex items-center justify-between gap-2 px-1">
                    <span className="truncate text-[13.5px] font-semibold">{nombre}</span>
                    {activo && <Check className="h-4 w-4 shrink-0 text-brand-ink" strokeWidth={2.2} aria-hidden />}
                  </span>
                  <span className="block px-1 pb-0.5 text-[11.5px] leading-snug text-text-3">
                    {id === "propio" ? "Suas três cores." : TEMAS[id].descripcion}
                  </span>
                </button>
              );
            })}
          </div>

          {a.tema === "propio" && (
            <div className="mt-4 space-y-3 rounded-xl border bg-subtle p-4">
              <div className="flex flex-wrap gap-4">
                {(
                  [
                    ["fondo", "Fundo"],
                    ["texto", "Texto"],
                    ["marco", "Moldura"],
                  ] as const
                ).map(([k, etiqueta]) => (
                  <label key={k} className="flex items-center gap-2 text-[13px] font-medium">
                    <input
                      type="color"
                      aria-label={`Cor de ${etiqueta.toLowerCase()}`}
                      value={colores[k]}
                      onChange={(e) => {
                        tocado.current = true;
                        setColores((c) => ({ ...c, [k]: e.target.value }));
                      }}
                      className="h-9 w-9 cursor-pointer rounded-lg border bg-transparent p-0.5"
                    />
                    {etiqueta}
                    <span className="font-mono text-[11px] text-text-3">{colores[k]}</span>
                  </label>
                ))}
              </div>
              {propio.ok ? (
                <p className="text-xs text-text-3">
                  O CRM gera os outros tons a partir destas três cores ({propio.modo === "dark" ? "tema escuro" : "tema claro"}).
                </p>
              ) : (
                <p role="alert" className="text-xs text-destructive">
                  {propio.error}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      <section className={styles.panel}>
        <CustomizationHeading icon={Type} title="Fonte, tamanho e densidade" />
        <div className={styles.body}>
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold">Fonte</legend>
            <div role="radiogroup" aria-label="Fonte" className={styles.settingsGrid}>
              {(Object.keys(LETRAS) as LetraId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={a.letra === id}
                  aria-label={LETRAS[id].nombre}
                  onClick={() => cambiar((x) => ({ ...x, letra: id }))}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left transition-colors",
                    a.letra === id ? "border-brand bg-brand-tint" : "border-border hover:border-border-strong"
                  )}
                  style={{ fontFamily: `var(${LETRAS[id].variable})` }}
                >
                  <span className="block text-[15px] font-semibold">Aa · {LETRAS[id].nombre}</span>
                  <span className="block truncate text-[12px] text-text-3">Olá, vocês fazem entregas?</span>
                </button>
              ))}
            </div>
          </fieldset>
          <Segmentos
            titulo="Tamanho"
            opciones={(Object.keys(TAMANOS) as TamanoId[]).map((id) => [id, TAMANOS[id].nombre])}
            valor={a.tamano}
            onCambio={(v) => cambiar((x) => ({ ...x, tamano: v as TamanoId }))}
          />
          <Segmentos
            titulo="Densidade"
            opciones={(Object.keys(DENSIDADES) as DensidadId[]).map((id) => [id, DENSIDADES[id].nombre])}
            valor={a.densidad}
            onCambio={(v) => cambiar((x) => ({ ...x, densidad: v as DensidadId }))}
          />
        </div>
      </section>

      </> : <section className={styles.panel}>
        <CustomizationHeading icon={ImageIcon} title="Fundo das conversas"
          description="Escolha o que aparece atrás das mensagens na Caixa de entrada." />
        <div className={styles.body}>
          {a.tema === "alto-contraste" && <p role="status" className={styles.hint}>O tema Alto contraste exibe um fundo liso para facilitar a leitura.</p>}
          <div role="radiogroup" aria-label="Modelos de fundo das conversas" className={styles.settingsGrid}>
            {(Object.keys(FUNDOS_CONVERSA) as FundoConversa[]).map(id => {
              const active = (a.fundoConversa ?? "tradicional") === id;
              const fundo = FUNDOS_CONVERSA[id];
              return <button key={id} type="button" role="radio" aria-checked={active} aria-label={fundo.nome}
                onClick={() => cambiar(current => ({ ...current, fundoConversa: id }))}
                className={cn("min-w-0 rounded-xl border bg-card p-2 text-left focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "border-brand ring-2 ring-brand-soft" : "hover:border-border-strong")}>
                <span aria-hidden data-fundo-conversa={id} className={cn("thread-bg grid h-24 content-center gap-2 rounded-lg border p-2", styles.wallpaperSample)}>
                  <span className={styles.sampleReceived} />
                  <span className={styles.sampleSent} />
                </span>
                <span className="mt-2 flex items-center justify-between gap-2 px-1 text-sm font-semibold">
                  {fundo.nome}{active && <Check size={16} className="shrink-0 text-brand-text" aria-hidden />}
                </span>
                <span className="block px-1 pb-1 pt-1 text-xs leading-snug text-text-2">{fundo.descricao}</span>
              </button>;
            })}
          </div>
        </div>
      </section>}

      <div className={styles.footer}>
        <p className="text-[13px] text-text-3">
          {propia
            ? "Suas preferências são salvas automaticamente neste dispositivo."
            : delNegocio
              ? "A aparência da equipe está em uso. Alterações feitas aqui se aplicam apenas a você."
              : "A aparência padrão do CRM está em uso. Alterações feitas aqui se aplicam apenas a você."}
        </p>
        <div className="flex flex-wrap gap-2">
          {/* Solo dueño y administradores: lo ven todos los que no eligieron la suya. */}
          {puedeConfigurar && (
            <Button onClick={() => void guardarDelNegocio()} disabled={guardando || (a.tema === "propio" && !propio.ok)}>
              {guardando ? "Aplicando…" : "Aplicar à equipe"}
            </Button>
          )}
          {propia && (
            <Button variant="ghost" onClick={usarLaDelNegocio}>
              Usar aparência da equipe
            </Button>
          )}
        </div>
        {aviso && (
          <p role="status" className="text-[13px] text-success-text">
            {aviso}
          </p>
        )}
        {error && (
          <p role="alert" className="text-[13px] text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function Segmentos({
  titulo,
  opciones,
  valor,
  onCambio,
}: {
  titulo: string;
  opciones: [string, string][];
  valor: string;
  onCambio: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-semibold">{titulo}</legend>
      <div role="radiogroup" aria-label={titulo} className="inline-flex rounded-full border bg-subtle p-1">
        {opciones.map(([id, nombre]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={valor === id}
            onClick={() => onCambio(id)}
            className={cn(
              "rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors",
              valor === id ? "bg-background text-foreground shadow-sm" : "text-text-3 hover:text-foreground"
            )}
          >
            {nombre}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Una bandeja en miniatura pintada con los tokens del tema. */
function Miniatura({ t }: { t: Record<string, string> }) {
  return (
    <span
      aria-hidden
      className="flex h-[92px] gap-1.5 overflow-hidden rounded-xl p-1.5"
      style={{ background: `linear-gradient(150deg, ${t["--marco-1"]}, ${t["--marco-2"]})` }}
    >
      <span className="flex w-5 flex-col items-center gap-1 rounded-md py-1.5" style={{ background: t["--bg"] }}>
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: t["--riel-activo"] }} />
        <span className="h-2.5 w-2.5 rounded-full border" style={{ borderColor: t["--border"] }} />
        <span className="h-2.5 w-2.5 rounded-full border" style={{ borderColor: t["--border"] }} />
      </span>
      <span className="flex w-[30%] flex-col gap-1 rounded-md p-1.5" style={{ background: t["--bg"] }}>
        {[0, 1, 2].map((i) => (
          <span key={i} className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t["--text-3"], opacity: 0.5 }} />
            <span className="h-1 flex-1 rounded-full" style={{ background: t["--text"], opacity: 0.55 }} />
          </span>
        ))}
      </span>
      <span className="flex flex-1 flex-col justify-end gap-1 rounded-md p-1.5" style={{ background: t["--chat-bg"] }}>
        <span className="h-2.5 w-[70%] rounded-full" style={{ background: t["--bubble-in"] }} />
        <span
          className="ml-auto h-2.5 w-[55%] rounded-full border"
          style={{ background: t["--bubble-out"], borderColor: t["--bubble-out-border"] }}
        />
        <span className="flex items-center gap-1">
          <span className="h-2.5 flex-1 rounded-full border" style={{ background: t["--bg"], borderColor: t["--border"] }} />
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: t["--enviar"] }} />
        </span>
      </span>
    </span>
  );
}
