import {
  ArrowUpRight,
  CircleCheckBig,
  KeyRound,
  Layers,
  TrendingUp,
  GraduationCap,
  MessagesSquare,
  ChartNoAxesColumn,
  CalendarDays,
  Kanban,
  Users,
  Headset,
  Bot,
  Megaphone,
  ReceiptText,
  Radar,
  FileText,
  Mail,
  ListChecks,
  Bell,
  Rocket,
  ChartColumn,
  Handshake,
  Sparkles,
  Target,
  Globe,
  ShieldCheck,
  Clock,
  Smartphone,
  BriefcaseBusiness,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-mark";
import { resolveAccentSet, type Branding } from "@/lib/branding";
import { glyphs, type LoginTheme } from "@/lib/settings-center";
import s from "./login-surface.module.css";
export const symbols = [
  MessagesSquare,
  ChartNoAxesColumn,
  CalendarDays,
  Kanban,
  Users,
  Headset,
  Bot,
  Megaphone,
  ReceiptText,
  Radar,
  FileText,
  Mail,
  ListChecks,
  Bell,
  Rocket,
  ChartColumn,
  Handshake,
  Sparkles,
  Target,
  Globe,
  ShieldCheck,
  Clock,
  Smartphone,
  BriefcaseBusiness,
];
export function LoginSurface({
  theme: t,
  brand,
  children,
  preview = false,
  portal = false,
}: {
  theme: LoginTheme;
  brand: Branding;
  children: React.ReactNode;
  preview?: boolean;
  portal?: boolean;
}) {
  const color = t.inherit ? brand.accent : t.accent;
  const palette = resolveAccentSet(color, "light");
  const font = {
    "Padrão do CRM": "var(--font-sans)",
    Inter: "var(--font-inter)",
    Manrope: "var(--font-manrope)",
    Urbanist: "var(--font-urbanist)",
    "DM Sans": "var(--font-dm-sans)",
    Archivo: "var(--font-archivo)",
    Atkinson: "var(--font-atkinson)",
    "IBM Plex Sans": "var(--font-plex-sans)",
  }[t.font ?? "Padrão do CRM"];
  const light = portal && t.background === "Automático";
  const background =
    t.background === "Imagem" && t.photo
      ? 'linear-gradient(#00171399,#001713cc),url("' +
        t.photo +
        '") center/cover'
      : t.background === "Automático"
        ? light
          ? "radial-gradient(ellipse at 3% 85%,color-mix(in srgb,var(--accent) 27%,white),transparent 76%),linear-gradient(155deg,#f5fbfa,var(--accent-tint))"
          : "radial-gradient(ellipse at 96% 80%,color-mix(in srgb,var(--accent) 82%,#008779),transparent 70%),linear-gradient(130deg,#061d1b,#0b302b)"
        : t.background === "Degradê"
          ? "linear-gradient(145deg," + t.first + "," + t.second + ")"
          : t.first;
  const darken = t.background === "Cor sólida" || t.background === "Degradê";
  const description =
    t.description ||
    (portal
      ? brand.portalWelcome ||
        "Acompanhe seus serviços, consulte documentos e fale com a equipe quando precisar."
      : "");
  const links = [
    [t.helpUrl, "Precisa de ajuda?"],
    [t.privacyUrl, "Privacidade"],
    [t.termsUrl, "Termos de uso"],
  ] as const;
  const features = t.features.filter((f) => f.enabled && f.title);
  const defaultTitle = portal
    ? "Tudo o que é seu, em um só lugar."
    : "Mais tempo para fechar bons negócios.";
  return (
    <div
      className={s.wrap}
      data-preview={preview}
      style={
        {
          fontFamily: font,
          "--accent": palette.accent,
          "--accent-text": palette.text,
          "--accent-fg": palette.fg,
          "--accent-hover": palette.hover,
          "--accent-soft": palette.soft,
          "--accent-tint": palette.tint,
          "--portal-accent": palette.accent,
          "--portal-accent-text": palette.text,
          "--portal-accent-fg": palette.fg,
          "--portal-hover": palette.hover,
          "--portal-muted": "#60707d",
          "--portal-paper": "white",
          "--portal-line": "#d6dfe3",
          "--portal-ink": "#13242b",
        } as React.CSSProperties
      }
    >
      <div className={s.layout} data-layout={t.layout}>
        <div className={s.access}>
          <div className={s.brand}>
            {t.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.logo} alt={brand.name} />
            ) : (
              <BrandLogo branding={brand} size="lg" />
            )}
            <b>{portal ? "Portal do cliente" : "CRM"}</b>
          </div>
          <div className={portal ? s.portal : s.form}>
            {portal && (
              <span className={s.key}>
                <KeyRound aria-hidden />
              </span>
            )}
            {children}
          </div>
          <footer className={s.footer}>
            <span>
              <ShieldCheck aria-hidden />
              {t.footer || "Acesso seguro"}
            </span>
            {links.map(
              ([href, label]) =>
                href && (
                  <a
                    key={label}
                    href={preview ? undefined : href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {label} <ArrowUpRight aria-hidden />
                  </a>
                ),
            )}
          </footer>
        </div>
        <section
          className={s.intro}
          data-light={light}
          style={{
            background,
            boxShadow: darken
              ? "inset 0 0 0 100vmax rgba(0,12,16,.56)"
              : undefined,
          }}
        >
          <svg
            className={s.waves}
            viewBox="0 0 700 820"
            preserveAspectRatio="none"
            fill="none"
            aria-hidden
          >
            {Array.from({ length: 50 }, (_, i) => (
              <path
                key={i}
                d={`M -120 ${605 + i * 6} C 280 ${1110 - i * 6} 425 ${200 + i * 15} 820 ${360 - i * 6}`}
                stroke="currentColor"
                strokeOpacity={0.03 + i * 0.002}
              />
            ))}
          </svg>
          <div className={s.inside}>
            <div className={s.kicker}>
              {portal ? (
                <>
                  <Layers aria-hidden /> Portal do cliente
                </>
              ) : (
                <>
                  <Sparkles aria-hidden /> Inteligência comercial
                </>
              )}
            </div>
            <h2>
              {t.title === defaultTitle ? (
                portal ? (
                  <>
                    Tudo o que é seu,
                    <br />
                    <em>em um só lugar.</em>
                  </>
                ) : (
                  <>
                    Mais tempo para
                    <br />
                    fechar <em>bons negócios.</em>
                  </>
                )
              ) : (
                t.title
              )}
            </h2>
            {description && <p>{description}</p>}
            {!portal && t.panel === "Gráfico" ? (
              <SalesExample />
            ) : (
              t.panel !== "Somente texto" &&
              features.length > 0 && (
                <div className={s.features}>
                  {features.map((x, i) => {
                    const Icon =
                      portal && x.icon === "Início" && x.title === "Meus cursos"
                        ? GraduationCap
                        : (symbols[glyphs.indexOf(x.icon)] ?? MessagesSquare);
                    return (
                      <div key={i}>
                        <span>
                          <Icon aria-hidden />
                        </span>
                        <div>
                          <b>{x.title}</b>
                          {x.description && <p>{x.description}</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function SalesExample() {
  const curve =
    "M0 110 C35 98 44 59 82 80S124 94 162 60S206 36 237 49S277 78 314 43S355 72 414 10";
  return (
    <div className={s.mock} aria-hidden>
      <div className={s.row}>
        <b>Vendas do mês</b>
        <span>
          <TrendingUp /> 18,4%
        </span>
      </div>
      <strong>R$ 48.750</strong>
      <svg className={s.chart} viewBox="0 0 430 130" preserveAspectRatio="none">
        <defs>
          <linearGradient id="wpSalesArea" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".5" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0 22H430M0 65H430M0 107H430"
          stroke="#ffffff25"
          strokeDasharray="5 5"
        />
        <path d={curve} fill="none" stroke="currentColor" strokeWidth="3.5" />
        <path d={curve + "V130H0Z"} fill="url(#wpSalesArea)" />
        <circle
          cx="414"
          cy="10"
          r="6"
          fill="currentColor"
          stroke="white"
          strokeWidth="2"
        />
      </svg>
      <small>Dados ilustrativos</small>
      <div className={s.toast}>
        <span>
          <CircleCheckBig />
        </span>
        <div>
          <b>Proposta aprovada</b>
          <small>Estúdio Flora · R$ 3.200</small>
        </div>
      </div>
    </div>
  );
}
