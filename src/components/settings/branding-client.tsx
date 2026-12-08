"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Eye, Inbox, PanelsTopLeft, Palette, Store } from "lucide-react";
import {
  ACCENT_PRESETS,
  BRANDING_DESCRIPTION_MAX_LENGTH,
  DEFAULT_BRANDING,
  isValidHex,
  PORTAL_WELCOME_MAX_LENGTH,
  portalWelcomeText,
  resolveAccentSet,
  resolveNavAccentSet,
  type AccentSet,
  type Branding,
} from "@/lib/branding";
import {
  CURRENCY_GROUPS,
  CURRENCY_OPTIONS,
  DEFAULT_CURRENCY,
  type Currency,
} from "@/lib/money";
import { cn } from "@/lib/utils";
import { useResolvedTheme } from "@/components/use-theme";
import { BrandLogo, BrandTile } from "@/components/brand-mark";
import { navItemClass } from "@/components/app-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/ui/page-header";
import { CustomizationHeading } from "./customization-heading";
import styles from "./customization.module.css";

/** Los tokens del acento, para sobreescribirlos SOLO dentro de una caja. */
function accentVars(s: AccentSet): React.CSSProperties {
  return {
    "--accent": s.accent,
    "--accent-hover": s.hover,
    "--accent-soft": s.soft,
    "--accent-tint": s.tint,
    "--accent-text": s.text,
    "--accent-fg": s.fg,
  } as React.CSSProperties;
}

export function BrandingClient({
  favicon = null,
  logo,
  kicker = "CRM · WhatsApp",
  defaultTabDescription,
}: {
  /** 028 — La etiqueta bajo el logo, la misma que enseña el menú. */
  kicker?: string;
  logo: ReactNode;
  defaultTabDescription: string;
  /**
   * Logo subido, solo para la vista previa: se sube y se quita en su propia
   * tarjeta. Llega del servidor y no del fetch de abajo a propósito: esa
   * tarjeta hace `router.refresh()` al subir o quitar, la página vuelve a
   * pasar la prop y la vista previa cambia sin recargar. Leído una sola vez
   * al montar, se quedaría con el logo de antes.
   */
  favicon?: Branding["favicon"];
}) {
  const router = useRouter();
  const mode = useResolvedTheme();
  const [name, setName] = useState("");
  const [description, setDescription] = useState(DEFAULT_BRANDING.description);
  const [portalWelcome, setPortalWelcome] = useState(DEFAULT_BRANDING.portalWelcome);
  const [accent, setAccent] = useState<string>(DEFAULT_BRANDING.accent);
  const [currency, setCurrency] = useState<Currency>(DEFAULT_CURRENCY);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/settings/branding")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { branding: Branding } | null) => {
        if (d) {
          setName(d.branding.name);
          setDescription(d.branding.description ?? "");
          setPortalWelcome(d.branding.portalWelcome ?? "");
          setAccent(d.branding.accent);
          if (d.branding.currency) setCurrency(d.branding.currency);
        }
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  const isPreset = accent.toLowerCase() in ACCENT_PRESETS;
  // La vista previa muestra el acento tal como se verá en el tema activo: los
  // presets están pensados para fondo claro y en oscuro se aclaran. La barra
  // lateral es azul marino en los dos temas y lleva su propio cálculo.
  const previewSet = resolveAccentSet(accent, mode);
  const navSet = resolveNavAccentSet(accent);
  const previewBrand = { name: name.trim() || DEFAULT_BRANDING.name, accent, favicon };
  const tabTitle = `${previewBrand.name} — ${description.trim() || defaultTabDescription}`;

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    const res = await fetch("/api/settings/branding", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim(), description: description.trim(), portalWelcome: portalWelcome.trim(), accent, currency }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "Não foi possível salvar");
      return;
    }
    setSaved(true);
    // Re-renderiza el árbol server (layout raíz inyecta el acento y el título)
    router.refresh();
  }

  return (
    <div className={styles.page}>
      <PageHeader variant="featured" icon={Palette} title="Marca do CRM"
        description="Personalize a identidade da empresa no CRM e no Portal do cliente." />
      <div className={styles.columns}>
        {!loaded ? <p role="status" className={styles.hint}>Carregando marca…</p> : (
          <form className={styles.stack} onSubmit={event => { event.preventDefault(); void save(); }}>
            <section className={styles.panel}>
              <CustomizationHeading icon={Store} title="Identidade da empresa" />
              <div className={styles.body}>
                <div className={styles.fields}>
                  <label className={styles.field}>
                    Nome da empresa
                    <Input id="brand-name" maxLength={30} value={name} onChange={e => setName(e.target.value)} placeholder="WordPane CRM" required />
                  </label>
                  <label className={styles.field}>
                    Moeda da empresa
                    <select id="brand-currency" value={currency} onChange={e => setCurrency(e.target.value as Currency)} aria-describedby="brand-currency-info">
                      {CURRENCY_GROUPS.map(group => (
                        <optgroup key={group.id} label={group.label}>
                          {CURRENCY_OPTIONS.filter(option => option.group === group.id).map(option => (
                            <option key={option.code} value={option.code}>{option.code} · {option.name} ({option.where})</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                </div>
                <p className={styles.hint} id="brand-currency-info">O pipeline soma as negociações na moeda da empresa. Valores em outras moedas aparecem nos cartões.</p>
                <label className={styles.field}>
                  Descrição do CRM no navegador
                  <Input id="brand-description" maxLength={BRANDING_DESCRIPTION_MAX_LENGTH}
                    value={description} onChange={e => setDescription(e.target.value)}
                    placeholder="Ex. Atendimento e vendas em um só lugar"
                    aria-describedby="brand-description-info" />
                </label>
                <p className={styles.hint} id="brand-description-info">
                  Aparece ao lado do nome na aba do navegador. Deixe em branco para usar o texto padrão.
                </p>
              </div>
            </section>
            <section className={styles.panel}>
              <CustomizationHeading icon={PanelsTopLeft} title="Portal do cliente" />
              <div className={styles.body}>
                <label className={styles.field}>
                  Mensagem de boas-vindas
                  <Textarea id="brand-portal-welcome" rows={3} maxLength={PORTAL_WELCOME_MAX_LENGTH}
                    value={portalWelcome} onChange={event => setPortalWelcome(event.target.value)}
                    placeholder="Ex. Acompanhe suas solicitações e consulte suas faturas por aqui."
                    aria-describedby="brand-portal-welcome-info" />
                </label>
                <p className={styles.hint} id="brand-portal-welcome-info">
                  Aparece na tela de entrada do Portal do cliente. Deixe em branco para usar a mensagem padrão.
                </p>
              </div>
            </section>
            <section className={styles.panel}>
              <CustomizationHeading icon={Palette} title="Cor de destaque" />
              <div className={styles.body}>
                <div className={styles.palette} role="group" aria-label="Cores de destaque">
                  {Object.entries(ACCENT_PRESETS).map(([hex, preset]) => {
                    const active = accent.toLowerCase() === hex;
                    return (
                      <button key={hex} type="button" aria-pressed={active} onClick={() => setAccent(hex)} className={styles.swatch}>
                        <span className={styles.dot} style={{ background: resolveAccentSet(hex, mode).accent }} />
                        <span className="flex-1">{preset.label}</span>
                        {active && <Check size={14} aria-hidden />}
                      </button>
                    );
                  })}
                  <label className={styles.swatch} data-custom={!isPreset}>
                    <input type="color" aria-label="Cor personalizada"
                      value={isValidHex(accent) ? accent : DEFAULT_BRANDING.accent}
                      onChange={e => setAccent(e.target.value)}
                      className="size-[1.15rem] shrink-0 cursor-pointer border-0 bg-transparent p-0" />
                    Personalizada
                  </label>
                </div>
                <p className={styles.hint}>O contraste se ajusta à cor escolhida e ao tema em uso.</p>
              </div>
            </section>
            <footer className={styles.footer}>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              {saved && <p role="status" className="text-sm text-brand-text">Marca salva.</p>}
              <Button type="submit" disabled={saving || !name.trim()}>{saving ? "Salvando…" : "Salvar marca"}</Button>
            </footer>
          </form>
        )}
        <div className={styles.stack}>
          {loaded && (
            <section className={styles.panel}>
              <CustomizationHeading icon={Eye} title="Prévia da marca" description="Confira como a identidade aparece antes de salvar." />
              <div className={styles.body}>
                <div className={styles.preview}>
                  <div className="nav-dark bg-subtle p-3 text-foreground" style={accentVars(navSet)}>
                    <div className="px-2 pt-0.5">
                      <BrandLogo branding={previewBrand} />
                      <span className="kicker mt-2 block">{kicker}</span>
                    </div>
                    <span className={cn(navItemClass(true), "mt-3")}>
                      <Inbox size={17} strokeWidth={1.8} aria-hidden />
                      <span>Caixa de entrada</span>
                    </span>
                  </div>
                  <div className={styles.previewApp} style={accentVars(previewSet)}>
                    <span className="rounded-full bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-fg">Botão de exemplo</span>
                  </div>
                </div>
                <div className="grid min-w-0 gap-2">
                  <h3 className="text-xs font-semibold text-text-2">Aba do navegador</h3>
                  <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-subtle px-3 py-2" style={accentVars(previewSet)}>
                    <BrandTile branding={previewBrand} className="size-5 rounded-md text-xs" />
                    <span className="min-w-0 truncate text-sm" title={tabTitle}>{tabTitle}</span>
                  </div>
                </div>
                <div className="grid min-w-0 gap-2">
                  <h3 className="text-xs font-semibold text-text-2">Entrada do portal</h3>
                  <div className="crm-brand-band min-w-0 rounded-lg px-4 py-3 text-white">
                    <p className="text-sm font-semibold">Portal do cliente</p>
                    <p className="crm-band-muted mt-1 text-sm [overflow-wrap:anywhere]">
                      {portalWelcomeText({ name: previewBrand.name, portalWelcome: portalWelcome.trim() })}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          )}
          {logo}
        </div>
      </div>
    </div>
  );
}
