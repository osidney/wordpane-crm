"use client";
import { PageControls } from "@/components/ui/page-controls";
import {
  ChevronLeft as PageLeft,
  ChevronRight as PageRight,
} from "lucide-react";
import Link from "next/link";
import { askCrm } from "@/components/ui/ask-crm";
import { useCallback, useRef, useEffect, useState } from "react";
import {
  CalendarDays,
  Library,
  PencilLine,
  Sparkles,
  Save,
  Smile,
  Hash,
  AtSign,
  Bookmark,
  Heart,
  MessageCircle,
  Send,
  Ellipsis,
  RefreshCw,
  Share2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  socialAction,
  type SocialResult,
  type Entry,
} from "@/server/marketing/social-actions";
import type { Publication } from "@/server/marketing/social-api";
import { OrganicDashboard } from "./organic-dashboard";
import { Head } from "./charts";
import s from "./marketing.module.css";

import { ChannelBadge, brandForAccount } from "@/components/channel-badge";
import {
  SocialSwitch,
  useAgendaFocus,
  SocialGovernance,
} from "./social-governance";
import { PostAutomation, AutomationSummary } from "./post-automation";
import { PostConversions } from "./post-conversions";
import { SocialCreative } from "./social-creative";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  GripVertical,
  CalendarClock,
  Plus,
  X,
  Copy,
  ImageIcon,
} from "lucide-react";
import st from "./social-studio.module.css";
import { useRouter } from "next/navigation";
import { SocialHeader, SocialNavigation } from "./social-navigation";
import { SocialOverview, type AutomationSnapshot } from "./social-overview";
import { socialLink, type SocialSection } from "@/lib/social-hub";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import { SocialCommunity } from "./social-community";
import { ProfilePicker } from "./social-scope";
import { commentNetworks } from "@/lib/marketing-community";
import c from "./social-scope.module.css";
const titles: Record<SocialSection, string> = {
  "visao-geral": "Visão geral",
  criar: "Estúdio de conteúdo",
  calendario: "Calendário editorial",
  biblioteca: "Biblioteca de publicações",
  aprovacoes: "Aprovações",
  equipe: "Equipe editorial",
  desempenho: "Desempenho orgânico",
  contas: "Contas conectadas",
  comentarios: "Comentários",
  mencoes: "Menções",
  avaliacoes: "Avaliações e reputação",
};
const descriptions: Record<SocialSection, string> = {
  "visao-geral": "Acompanhe publicações, interações e oportunidades.",
  criar: "Prepare a mídia e a legenda, escolha as redes e agende a publicação.",
  calendario: "Confira as datas e reorganize suas publicações.",
  biblioteca: "Encontre rascunhos, agendamentos e conteúdos publicados.",
  aprovacoes: "Envie rascunhos para revisão no portal do cliente.",
  equipe: "Planeje a criação de conteúdo e acompanhe a fila editorial.",
  desempenho: "Compare o alcance das publicações e os resultados no funil.",
  contas: "Confira os perfis disponíveis e as permissões de publicação.",
  comentarios:
    "Consulte publicações comentadas e gerencie regras por palavra-chave.",
  mencoes: "Revise as marcações disponíveis nas contas conectadas.",
  avaliacoes: "Acompanhe avaliações e o desempenho da unidade no Google.",
};
const blank: Publication = {
  caption: "",
  type: "image",
  media: "",
  schedule: null,
  accounts: [],
};
const labels: Record<string, string> = {
  client_review: "Com o cliente",
  client_approved: "Aprovada pelo cliente",
  client_changes: "Alterações solicitadas",
  draft: "Rascunho",
  changing: "Alterando",
  sending: "Em processamento",
  unknown: "Verifique na Zernio",
  scheduled: "Agendada",
  processing: "Em processamento",
  partial: "Publicação parcial",
  failed: "Falhou",
  published: "Publicada",
  cancelled: "Cancelada",
  canceled: "Cancelada",
};
const localDate = (d: Date) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
const channels: Record<string, string> = {
  pinterest: "Pinterest",
  youtube: "YouTube",
  facebook: "Facebook",
  googlebusiness: "Google",
  instagram: "Instagram",
  tiktok: "TikTok (rascunho no app)",
  linkedin: "LinkedIn",
  twitter: "X",
  threads: "Threads",
  bluesky: "Bluesky",
};
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });

function Logo({ platform }: { platform?: string }) {
  const channel =
    platform === "facebook" ? "facebook" : brandForAccount(platform || "");
  if (platform === "pinterest")
    return (
      <svg
        role="img"
        aria-label="Pinterest"
        width="21"
        height="21"
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="12" fill="#e60023" />
        <path
          fill="white"
          d="M8 22c-.2-1.6.1-3.2.4-4.4l1.2-5.2S9.3 11.6 9.3 10.6c0-1.7.8-3 2.1-3 1 0 1.5.8 1.5 1.7 0 1.1-.7 2.7-1 4-.3 1.2.6 2.2 1.8 2.2 2.2 0 3.7-2.8 3.7-6 0-2.5-1.8-4.3-4.9-4.3-3.6 0-5.9 2.6-5.9 5.5 0 1 .3 2 .9 2.5l-.4 1.9c-1.6-.7-2.6-2.5-2.6-4.6 0-3.8 3-7.2 8.2-7.2 4.4 0 7 3 7 6.4 0 4.5-2.4 7.6-5.9 7.6-1.3 0-2.4-.7-2.8-1.4-.6 2.4-.9 4.2-2.4 6.4Z"
        />
      </svg>
    );
  return channel ? <ChannelBadge channel={channel} className="size-5" /> : null;
}
export function SocialPreview({
  post,
  accounts,
  onReorder,
}: {
  onReorder?: (urls: string[]) => void;
  post: Publication;
  accounts: NonNullable<SocialResult["accounts"]>;
}) {
  const story = !!post.story;
  const [id, choose] = useState("");
  const [pos, show] = useState(0);
  const profile = accounts.find(
    (a) => a.id === (post.accounts.includes(id) ? id : post.accounts[0]),
  );
  const items = [post.media, ...(post.extras ?? [])].filter(
    (url) =>
      url.startsWith("https://") ||
      (typeof window !== "undefined" &&
        url.startsWith(
          window.location.origin + "/api/marketing/social-assets?",
        )),
  );
  const index = Math.min(pos, items.length - 1);
  const url = items[index];
  const move = (to: number) => {
    if (!url || !onReorder || to < 0 || to >= items.length) return;
    const ordered = items.slice();
    ordered.splice(index, 1);
    ordered.splice(to, 0, url);
    onReorder(ordered);
    show(to);
  };
  const caption =
    (profile && post.captions?.[profile.id]?.trim()) || post.caption;
  return (
    <div className={st.preview}>
      {post.accounts.length > 1 && (
        <select
          aria-label="Prévia por conta"
          value={profile?.id || ""}
          onChange={(e) => choose(e.target.value)}
        >
          {post.accounts.map((i) => {
            const a = accounts.find((item) => item.id === i);
            return (
              <option value={i} key={i}>
                {a
                  ? channels[a.platform] + " · " + a.name
                  : "Conta indisponível"}
              </option>
            );
          })}
        </select>
      )}
      <div className={s.between}>
        <strong className={s.row}>
          <Eye size={16} />{" "}
          {profile
            ? "Prévia · " + channels[profile.platform]
            : "Prévia da publicação"}
        </strong>
        <small>
          {story
            ? "Story · 9:16"
            : items.length > 1
              ? "Carrossel"
              : post.type === "video"
                ? "Vídeo"
                : "Feed"}
        </small>
      </div>
      <div className={st.post} data-story={story}>
        <div className={s.between}>
          <div className={s.row}>
            <Logo platform={profile?.platform} />
            <strong>{profile?.name || "Selecione uma conta"}</strong>
          </div>
          <Ellipsis size={16} aria-hidden />
        </div>
        {post.title && <strong>{post.title}</strong>}
        {url ? (
          <>
            {post.type === "video" ? (
              <video controls preload="none" src={url} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                loading="lazy"
                alt={"Mídia " + (index + 1)}
                referrerPolicy="no-referrer"
                src={url}
              />
            )}
            {items.length > 1 && (
              <div className={s.between}>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Imagem anterior"
                  disabled={!index}
                  onClick={() => show(index - 1)}
                >
                  <ChevronLeft size={16} />
                </Button>
                <span aria-live="polite">
                  {index + 1} / {items.length}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Próxima imagem"
                  disabled={index === items.length - 1}
                  onClick={() => show(index + 1)}
                >
                  <ChevronRight size={16} />
                </Button>
              </div>
            )}
            {onReorder &&
              items.length > 1 &&
              items.length === (post.extras?.length ?? 0) + 1 && (
                <div className={s.row}>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!index}
                    onClick={() => move(index - 1)}
                  >
                    Mover para antes
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={index === items.length - 1}
                    onClick={() => move(index + 1)}
                  >
                    Mover para depois
                  </Button>
                </div>
              )}
          </>
        ) : (
          <div className={st.placeholder}>
            <ImageIcon size={28} />
            Sua mídia aparecerá aqui
          </div>
        )}
        {profile?.platform === "instagram" && !story && (
          <div className={s.between} aria-hidden>
            <div className={s.row}>
              <Heart size={20} />
              <MessageCircle size={20} />
              <Send size={20} />
            </div>
            <Bookmark size={20} />
          </div>
        )}
        {!story && (
          <p className="whitespace-pre-wrap">
            {profile && <strong>{profile.name} </strong>}
            <span>{caption || "Sua legenda aparecerá aqui."}</span>
          </p>
        )}
      </div>
      <small>
        {story ? "Legenda · " + caption : caption.length + " caracteres"} ·{" "}
        {post.schedule ? fmt(post.schedule) : "Sem agendamento"}
      </small>
    </div>
  );
}
export function SocialStudio({
  preferenceKey,
  days = 30,
  initial,
  overview,
}: {
  preferenceKey: string;
  days?: number;
  initial: SocialSection;
  overview?: AutomationSnapshot;
}) {
  const [allProfiles, expandProfiles] = useState(false);
  const [emojis, showEmojis] = useState(false);
  const captionField = useRef<HTMLTextAreaElement>(null);
  const dateField = useRef<HTMLInputElement>(null);
  const [section, tab] = useState<SocialSection>(initial);
  const [postId, focusPost] = useState<string>();
  const [jobId, focusJob] = useState<string>();
  const focus = useAgendaFocus<HTMLElement>(postId);
  const [source, from] = useState<Entry>();
  const [append, attach] = useState(false);
  const [move, requestMove] = useState<{ entry: Entry; time: string }>();
  const [anchor, anchorWeek] = useState("");
  const [weekly, week] = useState(false);
  const [search, searchFor] = useState("");
  const [state, statusFilter] = useState("");
  const [hover, over] = useState("");
  const region = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const scroll = () =>
    region.current?.closest(`.${s.page}`)?.scrollTo({ top: 0 });
  const updating = source?.state === "scheduled";
  const [model, set] = useState<SocialResult>({});
  const [profile, setProfile] = useState(""),
    [unit, setUnit] = useState("");
  const memory = useCallback(
    (name: string, value?: string) => {
      try {
        const k = preferenceKey + ":" + name;
        if (value !== undefined) localStorage.setItem(k, value);
        return localStorage.getItem(k) || "";
      } catch {
        return "";
      }
    },
    [preferenceKey],
  );
  const [key, select] = useState("");
  const [busy, wait] = useState(true);
  const [error, warn] = useState("");
  const [status, notify] = useState("");
  const [draftState, setDraftState] = useState(blank);
  const [review, open] = useState<Entry>();
  const [suggestion, suggest] = useState("");
  const [month, changeMonth] = useState(() =>
    localDate(new Date()).slice(0, 7),
  );
  const [day, filter] = useState("");
  const [page, paginate] = useState(0);

  const [ai, confirmAI] = useState(false);
  const [timezone, setTimezone] = useState("…");
  const {
    demo,
    accounts = [],
    entries: library = [],
    canPublish,
    keys = [],
  } = model;
  const units = section === "avaliacoes";
  const profiles = accounts.filter((a) =>
    units
      ? a.platform === "googlebusiness"
      : section === "comentarios"
        ? commentNetworks.includes(a.platform)
        : section === "mencoes"
          ? [...commentNetworks, "twitter"].includes(a.platform)
          : true,
  );
  const current = units
    ? (profiles.find((a) => a.id === unit) ?? profiles[0])
    : profiles.find((a) => a.id === profile);
  // Só uma publicação nova herda o perfil. Nunca redirecionar um rascunho em edição.
  const initialTarget = accounts.find((a) => a.id === profile);
  const draft =
    draftState === blank && initialTarget
      ? { ...blank, accounts: [initialTarget.id] }
      : draftState;
  function edit(value: Publication | ((previous: Publication) => Publication)) {
    setDraftState((previous) =>
      typeof value === "function"
        ? value(previous === blank ? draft : previous)
        : value,
    );
  }
  const scoped = current ? [current] : profiles;
  const entries =
    current && !units
      ? library.filter((e) => e.document.accounts.includes(current.id))
      : library;
  useEffect(() => {
    let alive = true;
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    async function init() {
      const base = await socialAction({ action: "init" });
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("keyId");
      const first = requested
        ? base.keys?.find((item) => item.id === requested)?.id
        : (base.keys?.find((k) => k.id === memory("connection"))?.id ??
          base.keys?.[0]?.id);
      const uuid = (ref: string | null) =>
        ref && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ref)
          ? ref.toLowerCase()
          : undefined;
      const post = uuid(params.get("post"));
      const job = uuid(params.get("job"));
      const loaded = first
        ? await socialAction({ action: "load", key: first, id: post })
        : {};
      if (alive) {
        set({ ...base, ...loaded });
        select(first || "");
        if (first) {
          if (!job && !post) setProfile(memory(first + ":profile"));
          setUnit(memory(first + ":unit"));
        }
        if (requested && !first) {
          warn(
            base.error || "A conexão indicada na Agenda não está disponível.",
          );
          return;
        }
        warn(loaded.error || base.error || "");
        if (!first || loaded.error) return;
        if (post) {
          tab("biblioteca");
          const index =
            loaded.entries?.findIndex((entry) => entry.id === post) ?? -1;
          if (index < 0) warn("Publicação indisponível nesta conexão.");
          else {
            paginate(Math.floor(index / 10));
            focusPost(post);
          }
        } else if (job) {
          tab("equipe");
          focusJob(job);
        }
      }
    }
    init()
      .catch(() => {
        if (alive) warn("Não foi possível consultar as conexões.");
      })
      .finally(() => {
        if (alive) wait(false);
      });
    return () => {
      alive = false;
    };
  }, [memory]);
  async function act(input: Parameters<typeof socialAction>[0]) {
    if (busy) return;
    wait(true);
    warn("");
    notify("");
    try {
      const r = await socialAction({ key, ...input });
      if (r.error) {
        warn(r.error);
        if (!review && !move) scroll();
        return;
      }
      set((prev) => ({ ...prev, ...r }));
      notify(r.message || "");
      if (r.caption) suggest(r.caption);
      if (r.message && !r.review) scroll();
      if (r.review && !move) {
        edit(blank);
        from(undefined);
        suggest("");
        attach(false);
        filter("");
        paginate(0);
        open(r.entries?.find((x) => x.id === r.review));
      }
      if (input.action === "update" || input.action === "cancel" || move) {
        if ((input.action === "update" && !move) || source?.id === input.id) {
          edit(blank);
          from(undefined);
          suggest("");
          attach(false);
        }
        requestMove(undefined);
        if (move) {
          filter("");
          anchorWeek(move.time.slice(0, 10));
          changeMonth(move.time.slice(0, 7));
          paginate(0);
        }
        scroll();
      }
      if (["approve", "remove", "update", "cancel"].includes(input.action)) {
        if (source?.id === input.id) {
          edit(blank);
          from(undefined);
          suggest("");
          attach(false);
        }
        open(undefined);
        scroll();
        filter("");
        paginate(0);
      }
    } catch {
      warn("Atualize a biblioteca antes de repetir a operação.");
      if (!review && !move) scroll();
    } finally {
      wait(false);
    }
  }
  const name = (id: string) => {
    const a = accounts.find((x) => x.id === id);
    return a ? channels[a.platform] + " · " + a.name : "Conta indisponível";
  };
  const when = (e: Entry) => e.document.schedule || e.created;
  const monthDate = new Date(month + "-01T12:00:00");
  const count = new Date(
    monthDate.getFullYear(),
    monthDate.getMonth() + 1,
    0,
  ).getDate();

  const resetFilters = () => {
    filter("");
    paginate(0);
    searchFor("");
    statusFilter("");
  };
  const go = (i: SocialSection) => {
    const url = new URL(socialLink(i, key), window.location.origin);
    if (days !== 30) url.searchParams.set("days", String(days));
    window.history.replaceState(null, "", url);
    focusPost(undefined);
    focusJob(undefined);
    tab(i);
    resetFilters();
    scroll();
  };
  async function choose(id: string, k: string) {
    if (busy) return;
    if (
      k !== key &&
      draftState !== blank &&
      !(await askCrm({
        title: "Trocar conexão?",
        message: "Descartar alterações e trocar de conexão?",
        confirmLabel: "Descartar e trocar",
        tone: "warning",
      }))
    )
      return;
    resetFilters();
    focusPost(undefined);
    focusJob(undefined);
    window.history.replaceState(null, "", socialLink(section, k));
    memory("connection", k);
    if (k !== key) {
      select(k);
      setProfile(memory(k + ":profile"));
      setUnit(memory(k + ":unit"));
      from(undefined);
      suggest("");
      attach(false);
      edit(blank);
      set((prev) => ({
        ...prev,
        entries: [],
        accounts: [],
        instagram: null,
        stats: undefined,
      }));
      await act({ action: "load", key: k });
      return;
    }
    memory(k + (units ? ":unit" : ":profile"), id);
    if (units) setUnit(id);
    else setProfile(id);
  }
  const today = localDate(new Date()).slice(0, 10);
  const pivot = new Date(
    (day ||
      (weekly && anchor) ||
      (today.startsWith(month) ? today : month + "-01")) + "T12:00",
  );
  const dates = Array.from({ length: weekly ? 7 : count }, (_, i) => {
    if (!weekly) return month + "-" + String(i + 1).padStart(2, "0");
    const d = new Date(pivot);
    d.setDate(d.getDate() - d.getDay() + i);
    return localDate(d).slice(0, 10);
  });
  const step = (by: number) => {
    const d = weekly ? new Date(pivot) : monthDate;
    if (weekly) d.setDate(d.getDate() + by * 7);
    else d.setMonth(d.getMonth() + by);
    const next = localDate(d);
    changeMonth(next.slice(0, 7));
    anchorWeek(next.slice(0, 10));
    filter("");
    paginate(0);
  };
  const filtered = entries.filter((e) => {
    const date = localDate(new Date(when(e))).slice(0, 10);
    return (
      (!state || state === e.state) &&
      (!search ||
        [e.document.caption, ...e.document.accounts.map(name)]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (section !== "calendario" || (day ? date === day : dates.includes(date)))
    );
  });
  if (section === "calendario")
    filtered.sort((a, b) => Date.parse(when(a)) - Date.parse(when(b)));
  const offset = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / 10) - 1),
  );
  const canMove = (e: Entry) =>
    e.state === "draft" ||
    (e.state === "scheduled" && canPublish && !e.client_contact_id);
  const moveTo = (entry: Entry, date: string) => {
    warn("");
    requestMove({
      entry,
      time: date + "T" + localDate(new Date(when(entry))).slice(11),
    });
  };
  const changeDraft = async (entry?: Entry, duplicate = false) => {
    if (
      draftState !== blank &&
      !(await askCrm({
        title: "Descartar alterações?",
        message: "Descartar as alterações do editor?",
        confirmLabel: "Descartar alterações",
        tone: "warning",
      }))
    )
      return;

    from(duplicate ? undefined : entry);
    edit(
      entry
        ? duplicate
          ? { ...entry.document, schedule: null }
          : entry.document
        : blank,
    );
    suggest("");
    attach(false);
    warn("");
    notify("");
    go("criar");
  };
  const selected = accounts.filter((a) => draft.accounts.includes(a.id));
  const applyCarousel = ([media, ...extras]: string[]) => {
    if (draft.story) {
      warn("Volte ao Feed para montar um carrossel.");
      scroll();
      return;
    }
    if (!media || extras.length > 9) return;
    edit((current) => ({ ...current, type: "image", media, extras }));
  };
  const showStory = !!draft.story;
  const allowStory =
    selected.length > 0 &&
    selected.every((a) => a.platform === "instagram") &&
    !draft.extras?.length &&
    !draft.instagramAutomation;
  const disableSave =
    busy ||
    (showStory && (!allowStory || !draft.media.trim())) ||
    (updating && (!canPublish || !draft.schedule)) ||
    !draft.accounts.length ||
    !draft.caption.trim();
  const insert = (text: string) => {
    const field = captionField.current;
    if (!field || busy) return;
    const start = field.selectionStart;
    const value =
      draft.caption.slice(0, start) +
      text +
      draft.caption.slice(field.selectionEnd);
    if (value.length > 4000) return;
    edit({ ...draft, caption: value });
    showEmojis(false);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + text.length, start + text.length);
    });
  };
  const saveDraft = async () => {
    if (disableSave) return;
    if (
      updating &&
      (!draft.schedule ||
        !(await askCrm({
          title: "Atualizar agendamento?",
          message:
            "Aplicar as alterações à publicação agendada para " +
            fmt(draft.schedule) +
            "?",
          confirmLabel: "Aplicar alterações",
          tone: "success",
        })))
    )
      return;
    void act({
      action: updating ? "update" : "save",
      post: draft,
      id: source?.id,
      ...(updating ? { confirmed: true as const } : {}),
    });
  };
  const community =
    section === "comentarios"
      ? "comments"
      : section === "mencoes"
        ? "mentions"
        : section === "avaliacoes"
          ? "reviews"
          : undefined;
  const statsDays = days === 7 || days === 90 ? days : 30;
  return (
    <div className={s.stack} ref={region} aria-busy={busy}>
      <SocialHeader
        picker={
          section !== "contas" && keys.length > 0 ? (
            <ProfilePicker
              key={section}
              units={units}
              profiles={profiles}
              current={current}
              disabled={busy}
              choose={choose}
              connections={keys}
              connection={key}
              manage={() => go("contas")}
            />
          ) : null
        }
        title={titles[section]}
        description={descriptions[section]}
        actions={
          <>
            {section === "visao-geral" && (
              <Button onClick={() => go("criar")}>
                <Plus size={16} />
                Nova publicação
              </Button>
            )}
            {section === "criar" && (
              <div className={s.row}>
                <Button
                  variant="outline"
                  disabled={disableSave}
                  onClick={saveDraft}
                >
                  <Save size={16} />
                  {updating ? "Atualizar agendamento" : "Salvar rascunho"}
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => {
                    dateField.current?.focus({ preventScroll: true });
                    dateField.current?.scrollIntoView({ block: "center" });
                    try {
                      dateField.current?.showPicker?.();
                    } catch {
                      /* Campo editável sem seletor nativo. */
                    }
                  }}
                >
                  <CalendarClock size={16} /> Agendar post
                </Button>
              </div>
            )}
          </>
        }
      >
        <SocialNavigation
          value={section}
          automations={!!overview}
          change={async (next) => {
            if (next !== "automacoes") {
              go(next);
              return;
            }
            if (
              draftState !== blank &&
              !(await askCrm({
                title: "Sair do Estúdio?",
                message: "As alterações não salvas serão descartadas.",
                confirmLabel: "Descartar e sair",
                tone: "warning",
              }))
            )
              return;
            router.push(instagramWorkspaceHref);
          }}
        />
      </SocialHeader>
      {section === "contas" && (
        <section className={c.box}>
          <div className={s.row}>
            {keys.length > 0 && (
              <select
                aria-label="Conexão"
                value={key}
                disabled={busy}
                onChange={(e) => void choose("", e.target.value)}
              >
                {keys.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            )}
            <a
              href="/agenda?vista=programacao&categoria=marketing"
              className="inline-flex items-center gap-2 text-sm font-medium text-accent-text"
            >
              <CalendarDays size={16} /> Ver na Agenda
            </a>
            {key && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => act({ action: "load", id: postId })}
              >
                Atualizar contas
              </Button>
            )}
          </div>

          {model.keys && !demo && (
            <SocialSwitch
              initial={!!canPublish}
              onChange={(enabled) =>
                set((prev) => ({ ...prev, canPublish: enabled }))
              }
            />
          )}
        </section>
      )}
      {!key && !busy && (
        <Link href="/settings/zernio" className={s.note}>
          Conectar uma conta em Configurações → Zernio
        </Link>
      )}
      {key && ["calendario", "biblioteca"].includes(section) && (
        <div className={s.row}>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => act({ action: "load", id: postId })}
          >
            <RefreshCw size={14} /> Atualizar biblioteca
          </Button>
        </div>
      )}
      {demo && !community && (
        <small>
          Simulador local · Contas e métricas fictícias. Nenhuma postagem
          externa.
        </small>
      )}
      {model.keys && ["criar", "contas"].includes(section) && !canPublish && (
        <p>
          Somente planejamento. O envio externo está desativado nesta
          instalação.
        </p>
      )}
      {busy && <p role="status">Carregando…</p>}
      {status && <p role="status">{status}</p>}
      {error && !review && !move && (
        <p role="alert" className={s.note}>
          {error}
        </p>
      )}
      {section === "visao-geral" && !busy && (
        <SocialOverview
          entries={entries}
          overview={overview}
          connected={!!key && !error}
          format={fmt}
          account={name}
          labels={labels}
          go={go}
          open={(entry) => {
            go("biblioteca");
            paginate(Math.floor(entries.indexOf(entry) / 10));
            focusPost(entry.id);
            const url = new URL(
              socialLink("biblioteca", key),
              window.location.origin,
            );
            url.searchParams.set("post", entry.id);
            window.history.replaceState(null, "", url);
          }}
        />
      )}
      {community && key && (
        <SocialCommunity
          key={[key, community, current?.id].join(":")}
          section={community}
          connection={key}
          profiles={scoped}
          scope={preferenceKey}
          demo={!!demo}
        />
      )}
      {section === "contas" && (
        <section className={s.card}>
          <div className={s.between}>
            <h2>Perfis da conexão</h2>
            <Link
              className="font-semibold text-brand-text"
              href="/settings/zernio"
            >
              Gerenciar no Zernio →
            </Link>
          </div>
          <div className={c.layout}>
            {[false, true].map((google) => (
              <div key={String(google)} className={c.stream}>
                <div>
                  <strong>
                    {google ? "Unidades do Google" : "Redes sociais"}
                  </strong>
                </div>
                {accounts
                  .filter((a) => (a.platform === "googlebusiness") === google)
                  .map((a) => (
                    <div key={a.id} className={s.between}>
                      <div className={c.row}>
                        <Logo platform={a.platform} />
                        <strong>{a.name}</strong>
                        <small>{channels[a.platform]}</small>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (google) {
                            setUnit(a.id);
                            memory(key + ":unit", a.id);
                            go("avaliacoes");
                          } else {
                            setProfile(a.id);
                            memory(key + ":profile", a.id);
                            go(
                              commentNetworks.includes(a.platform)
                                ? "comentarios"
                                : "desempenho",
                            );
                          }
                        }}
                      >
                        {google
                          ? "Ver avaliações"
                          : commentNetworks.includes(a.platform)
                            ? "Ver comentários"
                            : "Ver desempenho"}
                      </Button>
                    </div>
                  ))}
                {!accounts.some(
                  (a) => (a.platform === "googlebusiness") === google,
                ) && <div>Nenhuma conta conectada.</div>}
              </div>
            ))}
          </div>
          {!busy && !accounts.length && (
            <p>Nenhum perfil disponível nesta conexão.</p>
          )}
        </section>
      )}
      <div hidden={section !== "criar"}>
        <div className={st.editor}>
          <section className={s.card}>
            <div className={s.between}>
              <h2>
                {source
                  ? updating
                    ? "Editar agendamento"
                    : "Editar rascunho"
                  : "Nova publicação"}
              </h2>
              <span className={st.badge}>
                ● {source ? labels[source.state] : "Rascunho"}
              </span>
              {source && (
                <Button variant="ghost" size="sm" onClick={() => changeDraft()}>
                  Cancelar edição
                </Button>
              )}
            </div>
            <div className={s.form}>
              {current &&
                draftState !== blank &&
                !draft.accounts.includes(current.id) && (
                  <small>
                    Os destinos deste rascunho foram preservados. Confira os
                    perfis abaixo antes de enviar.
                  </small>
                )}
              <div className={s.between}>
                <div className={s.row}>
                  {accounts
                    .filter(
                      (a, i) =>
                        allProfiles || draft.accounts.includes(a.id) || i < 3,
                    )
                    .map((a) => (
                      <Button
                        key={a.id}
                        disabled={
                          busy ||
                          source?.state === "client_changes" ||
                          updating ||
                          (showStory && a.platform !== "instagram")
                        }
                        aria-pressed={draft.accounts.includes(a.id)}
                        className={st.profile}
                        size="sm"
                        variant={
                          draft.accounts.includes(a.id) ? "default" : "outline"
                        }
                        onClick={() =>
                          edit({
                            ...draft,
                            story:
                              showStory &&
                              draft.accounts.length === 1 &&
                              draft.accounts[0] === a.id
                                ? undefined
                                : draft.story,
                            instagramAutomation:
                              draft.instagramAutomation?.accountId === a.id
                                ? undefined
                                : draft.instagramAutomation,
                            captions: Object.fromEntries(
                              Object.entries(draft.captions || {}).filter(
                                ([id]) => id !== a.id,
                              ),
                            ),
                            boardIds: Object.fromEntries(
                              Object.entries(draft.boardIds || {}).filter(
                                ([id]) => id !== a.id,
                              ),
                            ),
                            accounts: draft.accounts.includes(a.id)
                              ? draft.accounts.filter((x) => x !== a.id)
                              : [...draft.accounts, a.id],
                          })
                        }
                      >
                        <Logo platform={a.platform} />
                        <span>
                          {a.name}
                          <small>{channels[a.platform] || a.platform}</small>
                        </span>
                      </Button>
                    ))}
                  {accounts.length > 3 &&
                    (allProfiles ||
                      accounts.length > draft.accounts.length) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-expanded={allProfiles}
                        onClick={() => expandProfiles(!allProfiles)}
                      >
                        {allProfiles ? <X size={16} /> : <Plus size={16} />}{" "}
                        {allProfiles ? "Recolher redes" : "Rede"}
                      </Button>
                    )}
                  {!accounts.length && !busy && (
                    <p>
                      Selecione uma conexão com perfis habilitados para
                      publicação.
                    </p>
                  )}
                </div>
                {(showStory ||
                  selected.some((a) => a.platform === "instagram")) && (
                  <div
                    className={st.format}
                    role="group"
                    aria-label="Formato da publicação"
                  >
                    <button
                      type="button"
                      aria-pressed={!showStory}
                      disabled={busy || updating}
                      onClick={() => edit({ ...draft, story: undefined })}
                    >
                      Feed
                    </button>
                    <button
                      type="button"
                      aria-pressed={showStory}
                      disabled={busy || updating || !allowStory}
                      onClick={() => {
                        attach(false);
                        edit({ ...draft, story: true });
                      }}
                    >
                      Story
                    </button>
                  </div>
                )}
              </div>
              {showStory && (
                <p role="status" className={s.note}>
                  Story do Instagram · Use uma foto ou vídeo vertical (9:16). A
                  legenda acompanha o envio e não é sobreposta à mídia.
                </p>
              )}
              {!allowStory &&
                selected.some((a) => a.platform === "instagram") && (
                  <small>
                    Para um Story, use somente Instagram, uma mídia e nenhuma
                    automação de comentários.
                  </small>
                )}
              <div className={st.partition}>
                {!key && <h3>Mídia</h3>}
                {!showStory && draft.media && draft.type === "image" && (
                  <label className={s.row}>
                    <input
                      type="checkbox"
                      checked={append}
                      onChange={(e) => attach(e.target.checked)}
                    />
                    Anexar novas imagens ao carrossel
                  </label>
                )}
                {key && (
                  <SocialCreative
                    key={key}
                    keyId={key}
                    media={draft.media}
                    mediaType={draft.type}
                    accounts={draft.accounts}
                    channels={selected.map((account) => account.platform)}
                    onCarousel={(urls) => {
                      applyCarousel(urls);
                      attach(false);
                    }}
                    onCaption={(caption) =>
                      edit((current) => ({ ...current, caption }))
                    }
                    onMedia={(url, type) => {
                      if (
                        append &&
                        type === "image" &&
                        (draft.extras?.length || 0) >= 9
                      ) {
                        warn("O carrossel já tem dez imagens.");
                        scroll();
                        return;
                      }
                      edit((current) =>
                        append &&
                        type === "image" &&
                        current.media &&
                        current.type === "image"
                          ? {
                              ...current,
                              extras: [...(current.extras || []), url],
                            }
                          : { ...current, media: url, type, extras: [] },
                      );
                    }}
                    onRefresh={() => void act({ action: "load" })}
                  />
                )}
                <div className={s.row}>
                  <select
                    disabled={busy}
                    aria-label="Tipo de mídia"
                    value={draft.type}
                    onChange={(e) =>
                      edit({
                        ...draft,
                        extras: [],
                        type: e.target.value === "video" ? "video" : "image",
                      })
                    }
                  >
                    <option value="image">Imagem</option>
                    <option value="video">Vídeo</option>
                  </select>
                  <input
                    disabled={busy}
                    className="min-w-0 flex-auto"
                    type="url"
                    aria-label="URL pública da mídia"
                    placeholder="https://… · mídia pública"
                    value={draft.media}
                    onChange={(e) => edit({ ...draft, media: e.target.value })}
                  />
                </div>

                {!showStory && draft.type === "image" && (
                  <>
                    {draft.extras?.map((url, i) => (
                      <div key={i} className={s.row}>
                        <input
                          type="url"
                          className="min-w-0 flex-auto"
                          aria-label={"Imagem " + (i + 2)}
                          value={url}
                          disabled={busy}
                          onChange={(e) =>
                            edit({
                              ...draft,
                              extras: draft.extras?.map((v, j) =>
                                j === i ? e.target.value : v,
                              ),
                            })
                          }
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={"Remover imagem " + (i + 2)}
                          onClick={() =>
                            edit({
                              ...draft,
                              extras: draft.extras?.filter((_, j) => i !== j),
                            })
                          }
                        >
                          <X size={15} />
                        </Button>
                      </div>
                    ))}
                    {draft.media && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || (draft.extras?.length ?? 0) >= 9}
                        onClick={() =>
                          edit({
                            ...draft,
                            extras: [...(draft.extras ?? []), ""],
                          })
                        }
                      >
                        <Plus size={15} />
                        Adicionar imagem por URL
                      </Button>
                    )}
                  </>
                )}
              </div>
              <div className={st.partition}>
                <div className={s.between}>
                  <label htmlFor="wp-social-caption">
                    <strong>Legenda</strong>
                  </label>
                  <div className={s.row}>
                    {!ai ? (
                      <Button
                        className={st.ai}
                        variant="outline"
                        size="sm"
                        disabled={
                          busy ||
                          !draft.caption.trim() ||
                          draft.caption.length > 1500
                        }
                        onClick={() => confirmAI(true)}
                      >
                        <Sparkles size={15} /> Reescrever com IA
                      </Button>
                    ) : (
                      <>
                        <small>
                          {demo
                            ? "Gerar sugestão local?"
                            : "Enviar o texto à IA da empresa? Pode haver custo."}
                        </small>
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            confirmAI(false);
                            void act({
                              action: "caption",
                              brief: draft.caption,
                              confirmed: true,
                            });
                          }}
                        >
                          Gerar sugestão
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => confirmAI(false)}
                        >
                          Cancelar
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <div className={st.caption}>
                  <textarea
                    ref={captionField}
                    id="wp-social-caption"
                    disabled={busy}
                    rows={5}
                    maxLength={4000}
                    placeholder="Escreva sua legenda ou uma ideia para a IA…"
                    value={draft.caption}
                    onChange={(e) =>
                      edit({ ...draft, caption: e.target.value })
                    }
                  />
                  <div className={s.between}>
                    <div className={s.row}>
                      <button
                        disabled={busy}
                        type="button"
                        aria-label="Emojis"
                        aria-expanded={emojis}
                        onClick={() => showEmojis(!emojis)}
                      >
                        <Smile size={17} />
                      </button>
                      <button
                        disabled={busy}
                        type="button"
                        aria-label="Inserir hashtag"
                        onClick={() => insert("#")}
                      >
                        <Hash size={17} />
                      </button>
                      <button
                        disabled={busy}
                        type="button"
                        aria-label="Inserir menção"
                        onClick={() => insert("@")}
                      >
                        <AtSign size={17} />
                      </button>
                    </div>
                    <small>{draft.caption.length} caracteres</small>
                  </div>
                  {emojis && (
                    <div className={s.row}>
                      {[
                        "😀",
                        "❤️",
                        "💡",
                        "☕",
                        "🔥",
                        "🚀",
                        "🎉",
                        "👇",
                        "👏",
                        "😍",
                        "✨",
                        "✅",
                      ].map((emoji) => (
                        <button
                          disabled={busy}
                          key={emoji}
                          type="button"
                          onClick={() => insert(emoji)}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {suggestion && (
                  <div className={s.note}>
                    <p>{suggestion}</p>
                    <div className={s.row}>
                      <Button
                        size="sm"
                        onClick={() => {
                          edit({ ...draft, caption: suggestion });
                          suggest("");
                        }}
                      >
                        Usar legenda
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => suggest("")}
                      >
                        Descartar
                      </Button>
                    </div>
                  </div>
                )}

                {source?.client_note && (
                  <div className={s.note}>
                    <strong>Mensagem do cliente</strong>
                    <p>{source.client_note}</p>
                  </div>
                )}
                {selected.some(
                  (a) => a.platform === "youtube" || a.platform === "pinterest",
                ) && (
                  <label className={st.field}>
                    Título para YouTube ou Pinterest
                    <input
                      disabled={busy}
                      value={draft.title || ""}
                      maxLength={100}
                      onChange={(e) =>
                        edit({ ...draft, title: e.target.value })
                      }
                    />
                  </label>
                )}
                {selected
                  .filter((a) => a.platform === "pinterest")
                  .map((a) => (
                    <label key={a.id} className={st.field}>
                      ID da pasta (opcional) · {a.name}
                      <input
                        disabled={busy}
                        value={draft.boardIds?.[a.id] || ""}
                        onChange={(e) =>
                          edit({
                            ...draft,
                            boardIds: {
                              ...draft.boardIds,
                              [a.id]: e.target.value,
                            },
                          })
                        }
                      />
                    </label>
                  ))}
                {selected.length > 0 && (
                  <details className={st.details}>
                    <summary>Personalizar legendas por conta</summary>
                    {selected.map((a) => (
                      <label key={a.id} className={st.field}>
                        {name(a.id)}
                        <textarea
                          disabled={busy}
                          maxLength={4000}
                          rows={3}
                          placeholder="Usar legenda principal"
                          value={draft.captions?.[a.id] || ""}
                          onChange={(e) =>
                            edit({
                              ...draft,
                              captions: Object.fromEntries(
                                Object.entries({
                                  ...draft.captions,
                                  [a.id]: e.target.value,
                                }).filter(([, v]) => v.length > 0),
                              ),
                            })
                          }
                        />
                      </label>
                    ))}
                  </details>
                )}
                {selected.some((a) =>
                  ["youtube", "tiktok"].includes(a.platform),
                ) && (
                  <small>
                    Use vídeo para YouTube e TikTok. No TikTok, finalize o
                    rascunho no aplicativo.
                  </small>
                )}
                {selected.some((a) =>
                  ["googlebusiness", "pinterest"].includes(a.platform),
                ) && (
                  <small>
                    Google e Pinterest aceitam uma mídia por publicação neste
                    editor.
                  </small>
                )}
              </div>
              {!showStory && (
                <PostAutomation
                  key={source?.id ?? key}
                  draft={draft}
                  selected={selected}
                  context={model.instagram}
                  busy={busy}
                  onChange={edit}
                />
              )}
              <label className="grid min-w-0 gap-1">
                {updating ? "Agendar para" : "Agendar para (opcional)"}
                <input
                  disabled={busy}
                  ref={dateField}
                  type="datetime-local"
                  value={
                    draft.schedule ? localDate(new Date(draft.schedule)) : ""
                  }
                  onChange={(e) =>
                    edit({
                      ...draft,
                      schedule: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null,
                    })
                  }
                />
                <small>
                  Horário do dispositivo · {timezone}.{" "}
                  {updating
                    ? "A nova data deve estar no futuro."
                    : "Deixe vazio para publicar após aprovação."}
                </small>
              </label>
              <Button disabled={disableSave} onClick={saveDraft}>
                {updating
                  ? "Confirmar alterações no agendamento"
                  : "Salvar rascunho e revisar"}
              </Button>
            </div>
          </section>

          <section className={s.card + " " + st.side + " " + st.canvas}>
            <SocialPreview
              post={draft}
              accounts={accounts}
              onReorder={busy ? undefined : applyCarousel}
            />
            {selected.some((a) => a.platform === "instagram") &&
              !!draft.extras?.length && (
                <small>
                  No Instagram, todas as imagens seguem a proporção da primeira.
                  Confira os recortes antes de publicar.
                </small>
              )}
            <small>
              Prévia ilustrativa. A apresentação final varia conforme a rede.
            </small>
          </section>
        </div>
      </div>

      {(section === "aprovacoes" || section === "equipe") &&
        (key ? (
          <SocialGovernance
            editorial={section === "equipe"}
            selectedProfile={current?.id}
            key={key + section + current?.id}
            accounts={accounts}
            connection={key}
            jobId={jobId}
            libraryBusy={busy}
            openPost={async (id) => {
              if (busy) return;
              wait(true);
              try {
                const loaded = await socialAction({ action: "load", key, id });
                const entry = loaded.entries?.find((item) => item.id === id);
                if (!entry) {
                  warn(
                    loaded.error ||
                      "A publicação não está mais disponível. Atualize a fila.",
                  );
                  scroll();
                  return;
                }
                set((prev) => ({ ...prev, ...loaded }));
                if (entry.state === "draft" || entry.state === "client_changes")
                  changeDraft(entry);
                else open(entry);
              } catch {
                warn("Não foi possível abrir a publicação. Atualize a fila.");
                scroll();
              } finally {
                wait(false);
              }
            }}
            entries={entries}
            onRefresh={() => void act({ action: "load" })}
          />
        ) : (
          <p>Selecione uma conexão.</p>
        ))}
      {section === "desempenho" && key && (
        <OrganicDashboard
          key={key + current?.id}
          connection={key}
          accounts={scoped}
          initialDays={statsDays}
          demo={!!demo}
        />
      )}
      {(section === "calendario" || section === "biblioteca") && (
        <>
          <div className={st.summary}>
            {[
              ["Rascunhos", "draft"],
              ["Em aprovação", "client_review"],
              ["Agendadas", "scheduled"],
              ["Publicadas", "published"],
            ].map(([label, id]) => (
              <button
                type="button"
                key={id}
                aria-pressed={state === id}
                onClick={() => {
                  statusFilter(state === id ? "" : id || "");
                  paginate(0);
                }}
              >
                {label}
                <strong>{entries.filter((e) => e.state === id).length}</strong>
              </button>
            ))}
          </div>
          <div className={section === "calendario" ? st.calendar : s.stack}>
            {section === "calendario" && (
              <section className={s.card + " " + st.side}>
                <Head title="Programação" icon={CalendarDays} />
                <div className={s.between}>
                  <div className={s.row}>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label="Anterior"
                      onClick={() => step(-1)}
                    >
                      <ChevronLeft size={15} />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label="Próximo"
                      onClick={() => step(1)}
                    >
                      <ChevronRight size={15} />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        changeMonth(today.slice(0, 7));
                        anchorWeek(today);
                        filter(today);
                        paginate(0);
                      }}
                    >
                      Hoje
                    </Button>
                  </div>
                  <select
                    aria-label="Período do calendário"
                    value={weekly ? "week" : "month"}
                    onChange={(e) => {
                      week(e.target.value === "week");
                      anchorWeek(day || localDate(pivot).slice(0, 10));
                      filter("");
                      paginate(0);
                    }}
                  >
                    <option value="month">Mês</option>
                    <option value="week">Semana</option>
                  </select>
                </div>
                <div className={s.between}>
                  <input
                    aria-label="Mês do calendário"
                    type="month"
                    className="max-w-full"
                    value={month}
                    onChange={(e) => {
                      if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                        changeMonth(e.target.value);
                        anchorWeek("");
                        filter("");
                        paginate(0);
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => resetFilters()}
                  >
                    Limpar filtros
                  </Button>
                </div>
                {weekly && (
                  <small>
                    {dates[0]?.split("-").reverse().join("/")} a{" "}
                    {dates[6]?.split("-").reverse().join("/")}
                  </small>
                )}
                <div className={st.days}>
                  {["D", "S", "T", "Q", "Q", "S", "S"].map((l, i) => (
                    <small key={i}>{l}</small>
                  ))}
                  {dates.map((date, i) => {
                    const matching = entries.filter((e) =>
                      localDate(new Date(when(e))).startsWith(date),
                    );
                    return (
                      <button
                        key={date}
                        type="button"
                        aria-pressed={date === day}
                        aria-label={date + " · " + matching.length + " itens"}
                        aria-current={date === today ? "date" : undefined}
                        data-hover={hover === date}
                        style={{
                          gridColumn:
                            !weekly && !i ? monthDate.getDay() + 1 : undefined,
                        }}
                        onClick={() => {
                          anchorWeek(date);
                          filter(day === date ? "" : date);
                          paginate(0);
                        }}
                        onDragOver={(ev) => {
                          if (
                            ev.dataTransfer.types.includes(
                              "application/x-social-entry",
                            )
                          ) {
                            ev.preventDefault();
                            over(date);
                          }
                        }}
                        onDragLeave={() => over("")}
                        onDrop={(ev) => {
                          ev.preventDefault();
                          over("");
                          const e = entries.find(
                            (it) =>
                              it.id ===
                              ev.dataTransfer.getData(
                                "application/x-social-entry",
                              ),
                          );
                          if (!busy && e && canMove(e)) moveTo(e, date);
                        }}
                      >
                        {Number(date.slice(-2))}
                        {matching.length > 0 && (
                          <small>{matching.length}</small>
                        )}
                      </button>
                    );
                  })}
                </div>
                <small>
                  Arraste um rascunho ou agendamento para outra data ou use
                  Reagendar. Os números indicam o total do dia por data de
                  agendamento ou criação.
                </small>
              </section>
            )}
            <section className={s.card}>
              <div className={s.between}>
                <Head
                  title={
                    "Biblioteca de conteúdo" +
                    (day ? " · " + day.split("-").reverse().join("/") : "")
                  }
                  icon={Library}
                />
                <Button size="sm" onClick={() => go("criar")}>
                  <Plus size={16} />
                  Criar conteúdo
                </Button>
              </div>
              <div className={s.form}>
                <div className={s.row}>
                  <input
                    className="flex-auto"
                    type="search"
                    placeholder="Buscar legenda ou perfil"
                    aria-label="Buscar legenda ou perfil"
                    value={search}
                    onChange={(e) => {
                      searchFor(e.target.value);
                      paginate(0);
                    }}
                  />
                  <select
                    aria-label="Situação da publicação"
                    value={state}
                    onChange={(e) => {
                      statusFilter(e.target.value);
                      paginate(0);
                    }}
                  >
                    <option value="">Todas as situações</option>
                    {[
                      ...new Set(
                        entries
                          .map((e) => e.state)
                          .concat(state ? [state] : []),
                      ),
                    ].map((v) => (
                      <option key={v} value={v}>
                        {labels[v] || v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <small>
                {filtered.length} resultado(s) na biblioteca desta conexão (até
                500 itens).
              </small>
              {filtered.slice(offset * 10, offset * 10 + 10).map((e) => (
                <article
                  key={e.id}
                  className={s.note}
                  ref={e.id === postId ? focus : undefined}
                  tabIndex={e.id === postId ? -1 : undefined}
                  style={
                    e.id === postId
                      ? {
                          outline: "2px solid var(--accent-text)",
                          outlineOffset: "-2px",
                        }
                      : undefined
                  }
                  draggable={
                    !!(section === "calendario" && canMove(e) && !busy)
                  }
                  onDragStart={(ev) => {
                    ev.dataTransfer.effectAllowed = "move";
                    ev.dataTransfer.setData("application/x-social-entry", e.id);
                  }}
                  onDragEnd={() => over("")}
                >
                  <div className={s.between}>
                    <div className={s.row}>
                      {section === "calendario" && canMove(e) && (
                        <GripVertical className="cursor-grab" size={15} />
                      )}
                      <strong>{fmt(when(e))}</strong>
                    </div>
                    <span className={s.badge}>
                      {labels[e.state] || e.state}
                    </span>
                  </div>
                  <p className="line-clamp-3 whitespace-pre-wrap">
                    {e.document.caption}
                  </p>
                  <AutomationSummary entry={e} demo={demo} />
                  {overview &&
                    e.targets
                      ?.filter(
                        (t) =>
                          t.instagramId && /^\d{1,40}$/.test(t.instagramId),
                      )
                      .map((t) => (
                        <div key={t.accountId} className={s.row}>
                          <a
                            className="text-brand-text"
                            href={
                              instagramWorkspaceHref +
                              "?guia=comentarios&post=" +
                              t.instagramId
                            }
                          >
                            Ver comentários
                          </a>
                          {e.instagram_status === "bound" && (
                            <a
                              className="text-brand-text"
                              href={
                                instagramWorkspaceHref +
                                "?guia=resultados&post=" +
                                t.instagramId
                              }
                            >
                              Resultados da publicação
                            </a>
                          )}
                        </div>
                      ))}
                  {e.document.instagramAutomation &&
                    !demo &&
                    e.instagram_status === "bound" && (
                      <PostConversions id={e.id} />
                    )}
                  {e.document.accounts.map((id) => {
                    const target = e.targets?.find((t) => t.accountId === id);
                    return (
                      <div className={s.row} key={id}>
                        <Logo
                          platform={accounts.find((a) => a.id === id)?.platform}
                        />
                        <small>{name(id)}</small>
                        {target && (
                          <small>
                            {labels[target.status] || target.status}
                          </small>
                        )}
                        {target?.url?.startsWith("https://") && (
                          <a
                            className="font-semibold underline"
                            href={target.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Ver publicação
                          </a>
                        )}
                      </div>
                    );
                  })}
                  <div className={s.row}>
                    <Button
                      size="sm"
                      variant={
                        ["draft", "client_approved"].includes(e.state)
                          ? "default"
                          : "outline"
                      }
                      disabled={busy}
                      onClick={() => {
                        warn("");
                        open(e);
                      }}
                    >
                      {["draft", "client_approved"].includes(e.state)
                        ? "Revisar"
                        : "Visualizar"}
                    </Button>
                    {(canMove(e) || e.state === "client_changes") && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => changeDraft(e)}
                      >
                        <PencilLine size={14} />
                        Editar
                      </Button>
                    )}
                    {canMove(e) && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          moveTo(e, localDate(new Date(when(e))).slice(0, 10))
                        }
                      >
                        <CalendarClock size={14} />
                        Reagendar
                      </Button>
                    )}
                    {!demo &&
                      [
                        "scheduled",
                        "processing",
                        "partial",
                        "published",
                        "failed",
                        "unknown",
                        "sending",
                      ].includes(e.state) && (
                        <Button
                          size="sm"
                          disabled={busy}
                          variant="outline"
                          onClick={() => act({ action: "refresh", id: e.id })}
                        >
                          Consultar entrega
                        </Button>
                      )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={
                        busy || ["unknown", "sending"].includes(e.state)
                      }
                      onClick={() => changeDraft(e, true)}
                    >
                      <Copy size={14} />
                      Duplicar
                    </Button>
                    {e.state === "scheduled" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || !canPublish}
                        onClick={async () => {
                          if (
                            await askCrm({
                              title: "Cancelar agendamento?",
                              message:
                                "Cancelar o agendamento de " +
                                fmt(when(e)) +
                                " para " +
                                e.document.accounts.map(name).join(", ") +
                                "?",
                              confirmLabel: "Cancelar agendamento",
                              tone: "danger",
                            })
                          )
                            void act({
                              action: "cancel",
                              id: e.id,
                              confirmed: true,
                            });
                        }}
                      >
                        Cancelar agendamento
                      </Button>
                    )}
                  </div>
                </article>
              ))}
              {!filtered.length && <p>Sem publicações para esta seleção.</p>}
              {filtered.length > 10 && (
                <div className={s.between}>
                  <PageControls
                    page={offset + 1}
                    pages={Math.ceil(filtered.length / 10)}
                    previous={
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!offset}
                        onClick={() => paginate(offset - 1)}
                      >
                        <PageLeft aria-hidden />
                        <span>Anterior</span>
                      </Button>
                    }
                    next={
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={(offset + 1) * 10 >= filtered.length}
                        onClick={() => paginate(offset + 1)}
                      >
                        <span>Próxima</span>
                        <PageRight aria-hidden />
                      </Button>
                    }
                  />
                </div>
              )}
            </section>
          </div>
        </>
      )}
      {move && (
        <CrmDialog
          title="Reagendar publicação"
          busy={busy}
          icon={CalendarClock}
          onClose={() => requestMove(undefined)}
          footer={
            <Button
              disabled={busy || !move.time}
              onClick={() =>
                void act({
                  action: move.entry.state === "scheduled" ? "update" : "save",
                  post: {
                    ...move.entry.document,
                    schedule: new Date(move.time).toISOString(),
                  },
                  id: move.entry.id,
                  confirmed: true,
                })
              }
            >
              {move.entry.state === "scheduled"
                ? "Confirmar reagendamento"
                : "Salvar data no rascunho"}
            </Button>
          }
        >
          <div className={s.form}>
            <p>{move.entry.document.caption}</p>
            <small>{move.entry.document.accounts.map(name).join(" · ")}</small>
            <label className={st.field}>
              Data e hora do dispositivo
              <input
                type="datetime-local"
                value={move.time}
                onChange={(e) => requestMove({ ...move, time: e.target.value })}
              />
            </label>
            {error && <p role="alert">{error}</p>}
          </div>
        </CrmDialog>
      )}
      {review && (
        <CrmDialog
          title="Revisar publicação"
          busy={busy}
          icon={Share2}
          onClose={() => {
            open(undefined);
            warn("");
          }}
          footer={
            <div className={s.row}>
              <Button
                size="sm"
                disabled={busy}
                variant="outline"
                onClick={() => open(undefined)}
              >
                {review.state === "draft" ? "Manter rascunho" : "Fechar"}
              </Button>
              {review.state === "draft" && (
                <Button
                  size="sm"
                  disabled={busy}
                  variant="ghost"
                  onClick={async () => {
                    if (
                      await askCrm({
                        title: "Excluir rascunho?",
                        message: "Excluir este rascunho?",
                        confirmLabel: "Excluir rascunho",
                        tone: "danger",
                      })
                    )
                      void act({ action: "remove", id: review.id });
                  }}
                >
                  Excluir rascunho
                </Button>
              )}
              {["draft", "client_approved"].includes(review.state) && (
                <Button
                  size="sm"
                  disabled={busy || !canPublish}
                  onClick={() =>
                    act({
                      action: "approve",
                      id: review.id,
                      post: review.document,
                      confirmed: true,
                    })
                  }
                >
                  {demo
                    ? "Simular aprovação"
                    : review.document.schedule
                      ? "Aprovar e agendar"
                      : "Aprovar e publicar agora"}
                </Button>
              )}
            </div>
          }
        >
          <div className={s.form}>
            <strong>{review.document.accounts.map(name).join(" · ")}</strong>
            {review.client_note && (
              <p>Mensagem do cliente · {review.client_note}</p>
            )}
            <AutomationSummary entry={review} demo={demo} />
            <SocialPreview post={review.document} accounts={accounts} />
            {accounts.some(
              (a) =>
                a.platform === "tiktok" &&
                review.document.accounts.includes(a.id),
            ) && (
              <p>
                Conclua o vídeo do TikTok no aplicativo após receber o rascunho.
              </p>
            )}
            {["draft", "client_approved"].includes(review.state) && (
              <small>
                {demo
                  ? "Simulação sem envio."
                  : !canPublish
                    ? "O envio externo está desativado."
                    : review.document.schedule
                      ? "A confirmação agenda a publicação no horário indicado."
                      : "A confirmação publica imediatamente nas contas selecionadas."}
              </small>
            )}
            {review.state === "client_changes" && (
              <p>Reenvie ao cliente pela seção Aprovações.</p>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </CrmDialog>
      )}
    </div>
  );
}
