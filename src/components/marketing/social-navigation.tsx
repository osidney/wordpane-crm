"use client";
import type { ReactNode } from "react";
import st from "./social-studio.module.css";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChartSpline,
  Ellipsis,
  Library,
  LayoutDashboard,
  MessageCircle,
  AtSign,
  Star,
  PencilLine,
  ShieldCheck,
  UsersRound,
  Workflow,
  Cable,
} from "lucide-react";
import {
  GroupedNavigation,
  type NavigationGroup,
} from "@/components/ui/grouped-navigation";
import { socialLink, type SocialSection } from "@/lib/social-hub";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
type Destination = SocialSection | "automacoes";
const groups: NavigationGroup<Destination>[] = [
  {
    label: "Visão geral",
    icon: LayoutDashboard,
    items: [
      { value: "visao-geral", label: "Visão geral", icon: LayoutDashboard },
    ],
  },
  {
    label: "Criar conteúdo",
    icon: PencilLine,
    items: [{ value: "criar", label: "Criar conteúdo", icon: PencilLine }],
  },
  {
    label: "Calendário",
    icon: CalendarDays,
    items: [{ value: "calendario", label: "Calendário", icon: CalendarDays }],
  },
  {
    label: "Biblioteca",
    icon: Library,
    items: [{ value: "biblioteca", label: "Biblioteca", icon: Library }],
  },
  {
    label: "Automações",
    icon: Workflow,
    items: [{ value: "automacoes", label: "Automações", icon: Workflow }],
  },
  {
    label: "Mais",
    icon: Ellipsis,
    items: [
      {
        value: "comentarios",
        groupTitle: "Comunidade",
        label: "Comentários",
        icon: MessageCircle,
      },
      { value: "mencoes", label: "Menções", icon: AtSign },
      { value: "avaliacoes", label: "Avaliações e reputação", icon: Star },
      {
        value: "aprovacoes",
        groupTitle: "Conteúdo",
        label: "Aprovações",
        icon: ShieldCheck,
      },
      { value: "equipe", label: "Equipe editorial", icon: UsersRound },
      {
        value: "desempenho",
        groupTitle: "Gestão",
        label: "Desempenho",
        icon: ChartSpline,
      },
      { value: "contas", label: "Contas conectadas", icon: Cable },
    ],
  },
];
export function SocialNavigation({
  value,
  change,
  automations = true,
}: {
  value: Destination;
  change?: (next: Destination) => void;
  automations?: boolean;
}) {
  const router = useRouter();
  return (
    <GroupedNavigation
      label="Seções de redes sociais"
      value={value}
      groups={
        automations
          ? groups
          : groups.filter((g) => g.items[0]?.value !== "automacoes")
      }
      onChange={
        change ??
        ((next) =>
          router.push(
            next === "automacoes" ? instagramWorkspaceHref : socialLink(next),
          ))
      }
    />
  );
}

export function SocialHeader({
  title,
  picker,
  description,
  actions,
  children,
}: {
  title: string;
  picker?: ReactNode;
  description: string;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={st.sectionHeading}>
      <div
        className={
          st.title + " flex flex-wrap items-center justify-between gap-3"
        }
      >
        <h1>Redes sociais</h1>
        {picker}
      </div>
      <div className={st.headingNav}>{children}</div>
      <div className={st.sectionBar} data-social-section="">
        <div aria-live="polite">
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <div className={st.headingActions}>{actions}</div>
      </div>
    </div>
  );
}
