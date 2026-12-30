"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChartNoAxesCombined,
  Check,
  FlaskConical,
  LayoutDashboard,
  Mail,
  PanelsTopLeft,
  PenTool,
  Plus,
  Send,
  Settings2,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { blankSpec, version, type Spec } from "@/lib/email-marketing/campaign";
import { emailTemplates, seedEmail, type EmailBlock } from "@/lib/email-marketing/blocks";
import "./base.css";
import { Audience } from "./audience";
import { Journey } from "./journey";
import { EmailEditor, EmailTemplates, type SavedEmailItem } from "./editor";
import { EmailSettings } from "./settings";
import { EmailReports } from "./reports";
import { Experiment } from "./experiment";
import { Campaigns } from "./campaigns";
import { api, failure, type StudioData, type Review } from "./client";

const menu = [
  ["overview", "Visão geral", LayoutDashboard],
  ["campaigns", "Campanhas", Send],
  ["audience", "Público", Users],
  ["editor", "Editor", PenTool],
  ["templates", "Modelos", PanelsTopLeft],
  ["test", "Teste A/B/C", FlaskConical],
  ["journey", "Automações", Workflow],
  ["results", "Resultados", ChartNoAxesCombined],
] as const;
type View = (typeof menu)[number][0] | "review" | "crm";
type Draft = { id: string; revision: number };
type Modal = "new" | "details" | "settings" | null;

function Details({
  data,
  spec,
  create,
  onClose,
  onChange,
}: {
  data: StudioData;
  spec: Spec;
  create: boolean;
  onClose: () => void;
  onChange: (s: Spec) => void;
}) {
  const templates = [...data.templates.filter((t) => t.kind === "template"), ...emailTemplates];
  return (
    <CrmDialog icon={Mail} title={create ? "Criar campanha" : "Detalhes da campanha"} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const value = (k: string) => String(form.get(k) ?? "").trim(),
            name = value("name"),
            start = value("start");
          if (!name) return;
          const blocks =
            start === "reuse"
              ? spec.versions[0]
              : start === "empty"
                ? []
                : (templates[Number(start)]?.blocks ?? []);
          const next = create ? blankSpec(name, structuredClone(blocks)) : structuredClone(spec);
          next.name = name;
          next.listId = value("list") || null;
          next.subjects[0] = value("subject");
          next.preheader = value("preheader");
          onChange(next);
        }}
      >
        <label className="field">
          Nome interno
          <input
            name="name"
            defaultValue={create ? "" : spec.name}
            required
            maxLength={100}
            placeholder="Ex. Lançamento de julho"
            data-dialog-autofocus
          />
        </label>
        <label className="field">
          Público do CRM
          <select name="list" defaultValue={spec.listId ?? ""}>
            <option value="">Escolher depois</option>
            {data.lists.map((l) => (
              <option value={l.id} key={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Assunto principal
          <input
            name="subject"
            defaultValue={create ? "" : spec.subjects[0]}
            maxLength={100}
            placeholder="O que seus clientes vão receber?"
          />
        </label>
        <label className="field">
          Texto de prévia
          <input
            name="preheader"
            defaultValue={create ? "" : spec.preheader}
            maxLength={124}
            placeholder="Complemento do assunto na caixa de entrada"
          />
        </label>
        {create && (
          <label className="field">
            Ponto de partida
            <select name="start">
              <option value="empty">Começar do zero</option>
              <option value="reuse">Duplicar conteúdo atual</option>
              {templates.map((t, k) => (
                <option value={k} key={k}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="between wrap">
          <button className="act" type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="act green" type="submit">
            <Check size={16} />
            {create ? "Criar rascunho" : "Salvar alterações"}
          </button>
        </div>
      </form>
    </CrmDialog>
  );
}

export function EmailWorkspace({
  globalReport = false,
  initialCampaign,
  initialView,
}: {
  globalReport?: boolean;
  initialCampaign?: string;
  initialView?: string;
}) {
  const [view, setView] = useState<View>(
    globalReport
      ? "crm"
      : initialCampaign
        ? "results"
        : (menu.find(([key]) => key === initialView)?.[0] ?? "overview"),
  );
  const [data, setData] = useState<StudioData>(),
    [selected, select] = useState(initialCampaign ?? null);
  const [spec, setSpec] = useState<Spec>(() => blankSpec("Nova campanha", seedEmail()));
  const [draft, setDraft] = useState<Draft>(),
    [dirty, mark] = useState(false),
    [index, variant] = useState(0),
    [busy, lock] = useState(false);
  const [modal, show] = useState<Modal>(null),
    [notice, message] = useState(""),
    [error, fail] = useState("");
  const [summary, setSummary] = useState<Review | null>(null),
    [checking, check] = useState(false),
    [retry, refetch] = useState(0);
  const surface = useRef<HTMLDivElement>(null),
    inFlight = useRef(false),
    sequence = useRef(0),
    edits = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    const next = await api<StudioData>();
    if (id === sequence.current) setData(next);
  }, []);
  useEffect(() => {
    refresh().catch((e) => fail(failure(e)));
  }, [refresh]);
  useEffect(() => {
    if (!["campaigns", "results", "overview", "crm"].includes(view)) return;
    const interval = setInterval(() => {
      if (!document.hidden && !modal) void refresh().catch((e) => fail(failure(e)));
    }, 30000);
    return () => clearInterval(interval);
  }, [view, modal, refresh]);
  useEffect(() => {
    if (view !== "test" && view !== "review") return;
    let active = true;
    check(true);
    const delay = setTimeout(() => {
      api<Review>({ op: "review", spec, exclusions: view === "review" })
        .then((x) => {
          if (active) setSummary(x);
        })
        .catch((e) => {
          if (active) {
            setSummary(null);
            fail(failure(e));
          }
        })
        .finally(() => {
          if (active) check(false);
        });
    }, 260);
    return () => {
      active = false;
      clearTimeout(delay);
    };
  }, [spec, view, data?.settings, retry]);
  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => message(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  function update(change: Partial<Spec>) {
    edits.current++;
    if (change.mode) variant(0);
    mark(true);
    setSpec((s) => ({ ...s, ...change }));
  }
  function go(v: View) {
    show(null);
    setView(v);
    fail("");
    message("");
    surface.current?.scrollTo({ top: 0 });
    if (v === "review" || v === "test") {
      setSummary(null);
      check(true);
    }
  }
  async function guarded(fn: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    lock(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(failure(e));
      refetch((n) => n + 1);
      surface.current?.scrollTo({ top: 0 });
    } finally {
      inFlight.current = false;
      lock(false);
    }
  }
  async function save(s = spec, target = draft) {
    const at = edits.current;
    const result = await api<Draft>({ op: "save", spec: s, ...target });
    setDraft(result);
    if (edits.current === at) mark(false);
    return result;
  }
  async function persist() {
    await save();
    await refresh();
    message("Rascunho salvo.");
  }
  function onNew() {
    void guarded(async () => {
      if (dirty) await persist();
      show("new");
    });
  }
  function openDraft(id: string) {
    void guarded(async () => {
      if (dirty) await save();
      const row = await api<Draft & { spec: Spec }>(undefined, "?id=" + encodeURIComponent(id));
      setDraft({ id: row.id, revision: row.revision });
      setSpec(row.spec);
      variant(0);
      mark(false);
      go("editor");
    });
  }
  function setBlocks(blocks: EmailBlock[]) {
    const versions: Spec["versions"] = [...spec.versions];
    versions[index] = blocks;
    update({ versions });
  }
  async function saveTemplate(item: Omit<SavedEmailItem, "id">) {
    const saved = await api<SavedEmailItem>({ op: "template", ...item });
    setData((x) => x && { ...x, templates: [saved, ...x.templates] });
  }
  function onDelete(id: string) {
    void guarded(async () => {
      await api({ op: "deleteTemplate", id });
      await refresh();
      message("Item excluído.");
    });
  }
  function viewReport(id: string) {
    if (globalReport) {
      window.location.assign("/email-marketing?campanha=" + encodeURIComponent(id));
      return;
    }
    select(id);
    go("results");
  }
  function navigate(v: View) {
    if (v === "campaigns" && dirty) {
      void guarded(async () => {
        await persist();
        go(v);
      });
      return;
    }
    go(v);
    if (["campaigns", "results", "overview", "templates"].includes(v))
      refresh().catch((e) => fail(failure(e)));
  }
  function send(date: string | null) {
    if (!summary) return;
    void guarded(async () => {
      const saved = dirty || !draft ? await save() : draft;
      await api({ op: "launch", ...saved, spec, date, token: summary.token });
      setDraft(undefined);
      mark(false);
      setSpec(blankSpec("Nova campanha", seedEmail()));
      variant(0);
      go("campaigns");
      message(date ? "Campanha agendada." : "Campanha adicionada à fila.");
      await refresh();
    });
  }
  const settings = () => show("settings"),
    details = () => show("details"),
    close = () => show(null);
  const errorBox = error && (
    <div role="alert" className="hint between em-error">
      <span>{error}</span>
      <button
        className="act small"
        onClick={() => {
          fail("");
          refetch((n) => n + 1);
          refresh().catch((e) => fail(failure(e)));
        }}
      >
        Tentar novamente
      </button>
    </div>
  );
  if (!data)
    return (
      <div className="wp-email">
        <div className="work">
          {errorBox || (
            <div className="panel pad" role="status">
              Carregando e-mail marketing…
            </div>
          )}
        </div>
      </div>
    );
  return (
    <div className="wp-email" ref={surface}>
      <div className="work">
        <header id="wp-heading">
          <div>
            <h1>{globalReport ? "Resultados" : "E-mail marketing"}</h1>
            <p>
              {globalReport
                ? "Acompanhe as vendas por origem e abra o relatório de cada campanha."
                : "Crie campanhas e acompanhe as vendas no CRM."}
            </p>
          </div>
          {globalReport ? (
            <div className="row wrap">
              <Link href="/results" className="act">
                <ArrowLeft size={15} />
                Todos os resultados
              </Link>
              <Link href="/email-marketing" className="act">
                <Mail size={15} />
                E-mail marketing
              </Link>
            </div>
          ) : (
            <div className="topActions">
              <button className="act" onClick={settings} aria-label="Configurações de e-mail">
                <Settings2 size={16} />
                <span className="navCaption">Configurações</span>
              </button>
              <button className="act green" onClick={onNew} disabled={busy}>
                <Plus size={16} />
                Criar<span className="navCaption">campanha</span>
              </button>
            </div>
          )}
        </header>
        {!globalReport && (
          <nav id="wp-tabs" aria-label="E-mail marketing">
            {menu
              .filter(([v]) => v !== "journey" || data.canAutomate)
              .map(([key, label, Icon]) => (
                <button
                  key={key}
                  disabled={busy}
                  className="navLink"
                  aria-current={key === (view === "review" ? "test" : view) ? "page" : undefined}
                  onClick={() => navigate(key)}
                >
                  <Icon size={15} />
                  {label}
                </button>
              ))}
          </nav>
        )}
        {errorBox}
        {notice && (
          <div role="status" className="em-notice row">
            {notice}
            <button aria-label="Fechar aviso" onClick={() => message("")}>
              <X size={15} />
            </button>
          </div>
        )}
        <div id="wp-main">
          {(view === "overview" || view === "results" || view === "crm") && (
            <EmailReports
              view={view}
              items={data.items}
              currency={data.currency}
              includeSales={data.includeSales}
              selected={selected}
              onReport={viewReport}
              onCampaigns={() =>
                globalReport
                  ? window.location.assign("/email-marketing?aba=campaigns")
                  : navigate("campaigns")
              }
              onNew={() => (globalReport ? window.location.assign("/email-marketing?aba=editor") : onNew())}
            />
          )}
          {view === "campaigns" && (
            <Campaigns
              data={data}
              onSettings={settings}
              refresh={refresh}
              onNew={onNew}
              onEdit={openDraft}
              onReport={viewReport}
              onJourney={() => go("journey")}
            />
          )}
          {view === "audience" && (
            <Audience
              listId={spec.listId}
              onSelect={(listId) => {
                update({ listId });
                void refresh().catch((e) => fail(failure(e)));
              }}
              onContinue={() => go("editor")}
            />
          )}
          {view === "journey" &&
            (data.canAutomate ? (
              <Journey />
            ) : (
              <div className="panel pad">Acesso a tarefas e funil necessário para gerenciar automações.</div>
            ))}
          {view === "templates" && (
            <EmailTemplates
              templates={data.templates}
              onDelete={onDelete}
              onEditor={() => go("editor")}
              onUse={(blocks) => {
                setBlocks(blocks);
                go("editor");
              }}
            />
          )}
          {view === "editor" && (
            <EmailEditor
              key={(draft?.id || "blank") + "-" + index}
              name={spec.name}
              blocks={spec.versions[index]!}
              sender={data.settings.sender}
              templates={data.templates}
              subject={version(spec, index).subject}
              preheader={spec.preheader}
              dirty={dirty}
              onDraft={async () => {
                if (inFlight.current) throw new Error("Aguarde o salvamento em andamento.");
                inFlight.current = true;
                lock(true);
                try {
                  await persist();
                } finally {
                  inFlight.current = false;
                  lock(false);
                }
              }}
              onChange={setBlocks}
              onDelete={onDelete}
              onSettings={details}
              onContinue={() => go("test")}
              onSave={saveTemplate}
              onTemplates={() => go("templates")}
              onTest={async () => {
                await api({ op: "test", spec, variant: index });
              }}
              variant={index}
              onVariant={spec.mode === "content" ? variant : undefined}
            />
          )}
          {(view === "test" || view === "review") && (
            <Experiment
              spec={spec}
              update={(change) => {
                check(true);
                update(change);
              }}
              data={data}
              checking={checking}
              busy={busy}
              review={summary}
              final={view === "review"}
              onTest={() => go("test")}
              onReview={() => go("review")}
              onEdit={(k) => {
                variant(k);
                go("editor");
              }}
              onAudience={() => go("audience")}
              onSender={settings}
              onDetails={details}
              onSave={() => void guarded(persist)}
              onSend={send}
            />
          )}
        </div>
        {modal === "settings" && (
          <EmailSettings
            settings={data.settings}
            canConfigure={data.canConfigure}
            onSaved={(s) => {
              setData({ ...data, settings: s });
              close();
              message("Configurações salvas.");
            }}
            onAudience={() => go("audience")}
            onClose={close}
          />
        )}
        {(modal === "new" || modal === "details") && (
          <Details
            data={data}
            spec={spec}
            create={modal === "new"}
            onClose={close}
            onChange={(s) => {
              if (modal === "new") {
                close();
                void guarded(async () => {
                  const row = await api<Draft>({ op: "save", spec: s });
                  setDraft(row);
                  setSpec(s);
                  mark(false);
                  variant(0);
                  go("editor");
                  await refresh();
                });
              } else {
                close();
                update(s);
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
