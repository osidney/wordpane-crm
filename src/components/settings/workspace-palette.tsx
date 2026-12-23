"use client";
import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  Eye,
  ImageIcon,
  Palette as ColorIcon,
  RotateCcw,
  Sparkles,
  CalendarDays,
  Inbox,
  ListChecks,
  Users,
  Paintbrush,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_BRANDING,
  paletteTokens,
  resolveAccentSet,
  type Branding,
} from "@/lib/branding";
import {
  defaultPalette,
  palettePresets,
  type Palette,
} from "@/lib/workspace-palette";
import { CustomizationHeading } from "./customization-heading";
import s from "./customization.module.css";
import p from "./workspace-palette.module.css";

export function WorkspacePalette({ brand }: { brand: Branding }) {
  const [accent, setAccent] = useState(brand.accent);
  const [palette, set] = useState<Palette>(brand.palette ?? defaultPalette);
  const [message, notify] = useState("");
  const [busy, wait] = useState(false);
  const router = useRouter();
  const tokens = paletteTokens({ accent, palette });
  const colors = resolveAccentSet(accent);
  const dirty =
    accent !== brand.accent ||
    JSON.stringify(palette) !== JSON.stringify(brand.palette ?? defaultPalette);
  function select(a: string, menu: string, advisor: string) {
    setAccent(a);
    set((old) => ({
      menu,
      advisor,
      incoming: old.incoming,
      outgoing: old.outgoing,
    }));
    notify("");
  }
  function field(
    k: keyof Palette | "accent",
    title: string,
    description: string,
    fallback?: string,
  ) {
    const color = (k === "accent" ? accent : palette[k]) ?? fallback!;
    function change(value?: string) {
      if (k === "accent") setAccent(value ?? brand.accent);
      else set((old) => ({ ...old, [k]: value }));
      notify("");
    }
    return (
      <div className={p.field}>
        <label htmlFor={"wp-color-" + k}>
          <strong>{title}</strong>
          <small>{description}</small>
        </label>
        <div className="flex items-center gap-2">
          {fallback && palette[k as keyof Palette] && (
            <button
              type="button"
              onClick={() => change()}
              aria-label={"Automático · " + title}
              title="Usar a cor automática"
            >
              <RotateCcw size={14} />
            </button>
          )}
          <label className={p.code}>
            <input
              id={"wp-color-" + k}
              type="color"
              value={color}
              onChange={(e) => change(e.target.value)}
            />
            {fallback && !palette[k as keyof Palette]
              ? "Automático"
              : color.toUpperCase()}
          </label>
        </div>
      </div>
    );
  }
  async function save() {
    wait(true);
    notify("");
    try {
      const r = await fetch("/api/settings/branding/palette", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accent, palette }),
      });
      if (!r.ok) throw Error();
      notify("Cores salvas para toda a empresa.");
      router.refresh();
    } catch {
      notify(
        "Não foi possível salvar as cores. Confira sua conexão e tente novamente.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className={p.grid}>
      <fieldset className={s.stack} disabled={busy}>
        <section className={s.panel}>
          <CustomizationHeading
            title="Paleta de cores"
            icon={ColorIcon}
            description="Escolha uma combinação ou ajuste cada cor."
          />
          <div className={p.content}>
            <div className="flex flex-wrap gap-3">
              {palettePresets.map(([name, a, m, g]) => (
                <button
                  key={name}
                  type="button"
                  title={name}
                  aria-label={"Paleta " + name}
                  aria-pressed={
                    a === accent && m === palette.menu && g === palette.advisor
                  }
                  onClick={() => select(a, m, g)}
                  className={p.swatch}
                  style={{
                    background:
                      "linear-gradient(135deg," +
                      resolveAccentSet(a).accent +
                      " 50%," +
                      m +
                      " 50%)",
                  }}
                />
              ))}
            </div>
            {field(
              "accent",
              "Cor da marca",
              "Botões, links e ações principais",
            )}
            {field("menu", "Fundo do menu lateral", "Navegação e perfil")}
            {field(
              "advisor",
              "Destaques de IA",
              "Meu Dia, Prospecção e assistente",
            )}
            <details>
              <summary>Texto, ícones e seleção do menu</summary>
              {field(
                "text",
                "Texto",
                "Títulos e nomes dos módulos",
                tokens["--wp-side-text"],
              )}
              {field(
                "icon",
                "Ícones",
                "Símbolos dos módulos",
                tokens["--wp-side-icon"],
              )}
              {field(
                "selection",
                "Seleção",
                "Fundo do módulo ativo",
                tokens["--wp-side-selected"],
              )}
            </details>
            <details>
              <summary>Balões das conversas</summary>
              {field(
                "incoming",
                "Recebidas",
                "Mensagens dos clientes",
                "#ffffff",
              )}
              {field("outgoing", "Enviadas", "Respostas da equipe", "#d8f6e5")}
              <small>
                As cores personalizadas valem nos temas claro e escuro. O alto
                contraste mantém o tema próprio.
              </small>
            </details>
          </div>
        </section>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              set(defaultPalette);
              setAccent(DEFAULT_BRANDING.accent);
              notify("Padrão WordPane na prévia. Salve para aplicar.");
            }}
          >
            <RotateCcw size={15} />
            Restaurar padrão
          </Button>
          <Button type="button" disabled={!dirty || busy} onClick={save}>
            <Check size={15} />
            {busy ? "Salvando…" : "Salvar cores"}
          </Button>
        </div>
        <p role="status" className="text-sm text-text-2">
          {message}
        </p>
      </fieldset>
      <div className={s.stack}>
        <section className={s.panel}>
          <CustomizationHeading icon={Eye} title="Prévia ao vivo" />
          <div className={p.content}>
            <div
              className={p.preview}
              style={
                {
                  ...tokens,
                  "--button": colors.accent,
                  "--ink": colors.fg,
                } as CSSProperties
              }
            >
              <div className={"wp-side-preview " + p.side}>
                <BrandLogo branding={brand} />
                <strong>
                  <CalendarDays />
                  Meu dia
                </strong>
                <span>
                  <Inbox />
                  Caixa de entrada
                </span>
                <span>
                  <ListChecks />
                  Tarefas
                </span>
                <span>
                  <Users />
                  Contatos
                </span>
              </div>
              <div className={p.work}>
                <b>Meu dia</b>
                <div>
                  <Sparkles size={14} /> Direção do dia
                  <br />
                  <strong>3 prioridades</strong>
                </div>
                <span>Podemos conversar?</span>
                <span>Sim, às 10h.</span>
                <b>Agendar reunião</b>
              </div>
            </div>
            <small>
              O CRM ajusta os tons para manter o texto legível. Somente o
              proprietário pode alterar as cores da empresa.
            </small>
          </div>
        </section>
        <section className={s.panel}>
          <CustomizationHeading
            icon={Paintbrush}
            title="Personalizar a experiência"
          />
          <div className={p.links}>
            <Link href="/settings/branding">
              <ImageIcon size={16} />
              Logotipo e favicon
              <ArrowUpRight />
            </Link>
            <Link href="/settings/branding?guia=login">
              Login do CRM
              <ArrowUpRight />
            </Link>
            <Link href="/settings/branding?guia=portal-login">
              Login do portal do cliente
              <ArrowUpRight />
            </Link>
            <Link href="/settings/appearance">
              Tema, fontes e densidade
              <ArrowUpRight />
            </Link>
            <Link href="/settings/appearance?guia=fundos">
              Fundo das conversas
              <ArrowUpRight />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
