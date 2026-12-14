import {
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
}: {
  theme: LoginTheme;
  brand: Branding;
  children: React.ReactNode;
  preview?: boolean;
}) {
  const color = t.inherit ? brand.accent : t.accent;
  const palette = resolveAccentSet(color, "light");
  const background =
    t.background === "Imagem" && t.photo
      ? 'linear-gradient(#00171399,#001713cc),url("' +
        t.photo +
        '") center/cover'
      : t.background === "Automático"
        ? "linear-gradient(145deg,color-mix(in srgb," +
          color +
          " 50%,#0c2220),#071d1c)"
        : t.background === "Degradê"
          ? "linear-gradient(145deg," + t.first + "," + t.second + ")"
          : t.first;
  const darken = t.background === "Cor sólida" || t.background === "Degradê";
  return (
    <div
      className={s.wrap}
      data-preview={preview}
      style={
        {
          "--accent": palette.accent,
          "--accent-text": palette.text,
          "--accent-fg": palette.fg,
          "--accent-hover": palette.hover,
          "--accent-soft": palette.soft,
          "--accent-tint": palette.tint,
        } as React.CSSProperties
      }
    >
      <div className={s.layout} data-layout={t.layout}>
        <section
          className={s.intro}
          style={{
            background,
            boxShadow: darken
              ? "inset 0 0 0 100vmax rgba(0,12,16,.56)"
              : undefined,
          }}
        >
          <div className={s.brand}>
            {t.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.logo} alt={brand.name} />
            ) : (
              <BrandLogo branding={brand} size="lg" />
            )}
          </div>
          <div className={s.copy}>
            <strong>{t.title}</strong>
            <div>{t.description}</div>
          </div>
          <div className={s.features}>
            {t.features
              .filter((x) => x.enabled && x.title)
              .map((x, i) => {
                const Icon = symbols[glyphs.indexOf(x.icon)] ?? MessagesSquare;
                return (
                  <div key={i}>
                    <Icon aria-hidden />
                    <div>
                      <b>{x.title}</b>
                      <div>{x.description}</div>
                    </div>
                  </div>
                );
              })}
          </div>
          {t.footer && <div>{t.footer}</div>}
        </section>
        <div className={s.access}>{children}</div>
      </div>
    </div>
  );
}
