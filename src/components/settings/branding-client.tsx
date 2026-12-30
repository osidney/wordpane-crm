"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link"
import {LoginEditor} from "./login-editor"
import center from "./center.module.css"
import { useRouter,useSearchParams } from "next/navigation";
import { Coins, Check, Eye, PanelsTopLeft, Palette, Store } from "lucide-react";
import {
  ACCENT_PRESETS,
  BRANDING_DESCRIPTION_MAX_LENGTH,
  DEFAULT_BRANDING,
  isValidHex,
  PORTAL_WELCOME_MAX_LENGTH,
  portalWelcomeText,
  resolveAccentSet,
  type AccentSet,
  type Branding,
} from "@/lib/branding";
import {
  CURRENCY_GROUPS,
  CURRENCY_OPTIONS,
  DEFAULT_CURRENCY,
  type Currency,
} from "@/lib/money";
import { useResolvedTheme } from "@/components/use-theme";
import { BrandLogo, BrandTile } from "@/components/brand-mark";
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
  login, portalLogin, favicon = null,
  logo,
  horizontalLogo,
  defaultTabDescription,
}: {
  portalLogin?:React.ComponentProps<typeof LoginEditor>;
  login?:React.ComponentProps<typeof LoginEditor>;
  horizontalLogo?: Branding["logo"];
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
  const params=useSearchParams()
  const param=params.get("guia")??params.get("aba")
  const initialTab=login&&param==="login"?"Login do CRM":portalLogin&&param==="portal-login"?"Login do portal":"Identidade"
  const [tab,setTab]=useState(initialTab)
  useEffect(()=>{setTab(initialTab)},[initialTab])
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
  const previewBrand = { name: name.trim() || DEFAULT_BRANDING.name, accent, favicon, logo: horizontalLogo };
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
        description="Personalize a identidade da empresa no CRM e no Portal do cliente." actions={<Link href="/settings/appearance?guia=cores" className={center.btn}><Palette size={16}/> Cores e menu lateral</Link>} />
      <div className={center.tabs}>{["Identidade","Portal do cliente",...(login?["Login do CRM","Login do portal"]:[])].map(x=><button key={x} aria-pressed={tab===x} onClick={()=>setTab(x)}>{x}</button>)}</div>
      {login&&<div hidden={tab!=="Login do CRM"}><LoginEditor {...login}/></div>}
      {portalLogin&&<div hidden={tab!=="Login do portal"}><LoginEditor {...portalLogin}/></div>}
      <div className={styles.columns} style={tab.startsWith("Login do")?{display:"none"}:undefined}>
        {!loaded ? <p role="status" className={styles.hint}>Carregando marca…</p> : (
          <form className={styles.stack} onSubmit={event => { event.preventDefault(); void save(); }}>
            <section className={styles.panel} style={tab!=="Identidade"?{display:"none"}:undefined}>
              <CustomizationHeading icon={Store} title="Identidade da empresa" />
              <div className={styles.body}>
                <div className={styles.fields}>
                  <label className={styles.field}>
                    Nome da empresa
                    <Input id="brand-name" maxLength={30} value={name} onChange={e => setName(e.target.value)} placeholder="WordPane CRM" required />
                  </label>
                  <CurrencyField currency={currency} setCurrency={setCurrency} />
                </div>
                <p className={styles.hint} id="brand-currency-info">O funil de vendas soma as negociações na moeda da empresa. Valores em outras moedas aparecem nos cartões.</p>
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
            <section className={styles.panel} style={tab!=="Portal do cliente"?{display:"none"}:undefined}>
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
            <section className={styles.panel} style={tab!=="Identidade"?{display:"none"}:undefined}>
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
                  <div className="nav-dark grid grid-cols-[minmax(0,1fr)_auto] gap-3 bg-[linear-gradient(165deg,#10342e,#092824)] p-4 text-white">
                    <div className="min-w-0">
                      <p className="mb-2 text-xs text-white/80">Menu aberto</p>
                      <div className="flex h-10 min-w-0 items-center"><BrandLogo branding={previewBrand} /></div>
                    </div>
                    <div className="flex flex-col items-center border-l border-white/20 pl-3">
                      <p className="mb-2 text-xs text-white/80">Recolhido</p>
                      <BrandTile branding={previewBrand} className="size-10" />
                    </div>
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

function CurrencyField({currency, setCurrency}: {currency: Currency; setCurrency: (value: Currency) => void}) {
  return (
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
  );
}

export function CurrencySettings({initial}: {initial: Currency}) {
  const [currency, setCurrency] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const router = useRouter();

  async function saveCurrency() {
    setStatus("saving");
    try {
      const response = await fetch("/api/settings/branding", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currency }),
      });
      if (!response.ok) throw new Error();
      setSaved(currency);
      setStatus("saved");
      router.refresh();
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader variant="featured" icon={Coins} title="Moeda da empresa"
        description="Escolha a moeda usada para somar as negociações do funil de vendas." />
      <section className={styles.panel}>
        <CustomizationHeading icon={Store} title="Preferências comerciais" />
        <form className={styles.body} onSubmit={event => { event.preventDefault(); void saveCurrency(); }}>
          <div className="max-w-md">
            <CurrencyField currency={currency} setCurrency={value => { setCurrency(value); setStatus("idle"); }} />
          </div>
          <p className={styles.hint} id="brand-currency-info">
            Os cartões mantêm os valores na moeda original. A identidade visual é gerenciada pela Área de Clientes.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saved === currency || status === "saving"}>
              {status === "saving" ? "Salvando…" : "Salvar moeda"}
            </Button>
            <span role="status" className={styles.hint}>
              {status === "saved" && "Moeda salva."}
              {status === "error" && "Não foi possível salvar a moeda. Tente novamente."}
            </span>
          </div>
        </form>
      </section>
    </div>
  );
}
