"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChartNoAxesCombined,
  Check,
  Eye,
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
import { EmailEditor, EmailPreview, EmailTemplates, type SavedEmailItem } from "./editor";
import { EmailSettings } from "./settings";
import { EmailReports } from "./reports";
import { Experiment } from "./experiment";
import { Campaigns } from "./campaigns";
import { api, failure, type EmailPermissions, type StudioData, type Review } from "./client";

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
  permissions,
  globalReport = false,
  initialCampaign,
  initialView,
}: {
  permissions: EmailPermissions;
  globalReport?: boolean;
  initialCampaign?: string;
  initialView?: string;
}) {
  const [requestedView, setView] = useState<View>(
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
  const [modal, show] = useState<Modal>(
      !globalReport && permissions.configure && initialView === "configuracoes" ? "settings" : null,
    ),
    [notice, message] = useState(
      initialView === "configuracoes" && !permissions.configure
        ? "Seu perfil não permite configurar o remetente."
        : "",
    ),
    [error, fail] = useState("");
  const [summary, setSummary] = useState<Review | null>(null),
    [checking, check] = useState(false),
    [retry, refetch] = useState(0);
  const surface = useRef<HTMLDivElement>(null),
    inFlight = useRef(false),
    sequence = useRef(0),
    edits = useRef(0);
  const canWrite = draft ? permissions.edit : permissions.create;
  const canSend = permissions.send && (!!draft || canWrite);
  const canConfigure = permissions.configure && !!data?.canConfigure;
  const canAutomate = permissions.edit && permissions.send && !!data?.canAutomate;
  function accessible(v: View) {
    switch (v) {
      case "overview":
      case "results":
      case "crm":
        return permissions.analyze;
      case "editor":
        return canWrite || !!draft;
      case "test":
        return canWrite;
      case "review":
        return canSend;
      case "journey":
        return canAutomate;
      default:
        return true;
    }
  }
  const view = accessible(requestedView) ? requestedView : "campaigns";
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
    if (!canWrite) return;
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
    if (!(target ? permissions.edit : permissions.create))
      throw new Error("Seu perfil não permite salvar este rascunho.");
    const at = edits.current;
    const result = await api<Draft>({ op: "save", spec: s, ...target });
    setDraft(result);
    if (edits.current === at) mark(false);
    return result;
  }
  async function persist() {
    await save();
    if (view === "test" && !permissions.edit) go("editor");
    await refresh();
    message("Rascunho salvo.");
  }
  function mayLeaveDraft() {
    return (
      !dirty ||
      permissions.edit ||
      window.confirm(
        "Salvar o rascunho atual e continuar? Após salvar, seu perfil só poderá consultar esta campanha.",
      )
    );
  }
  function onNew() {
    if (!permissions.create || !mayLeaveDraft()) return;
    void guarded(async () => {
      if (dirty) await persist();
      show("new");
    });
  }
  function openDraft(id: string) {
    if (!mayLeaveDraft()) return;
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
  async function testVersion(k: number) {
    if (!canSend) throw new Error("Seu perfil não permite enviar testes.");
    await api({ op: "test", spec, variant: k, ...draft });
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
    if (v === "campaigns" && dirty && permissions.edit) {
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
    if (!canSend || !summary) return;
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
  const settings = canConfigure ? () => show("settings") : undefined,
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
                : permissions.create && permissions.analyze && data.includeSales
                  ? "Crie campanhas e acompanhe as vendas no CRM."
                  : permissions.create || permissions.edit || permissions.send
                    ? "Gerencie as campanhas de e-mail da sua equipe."
                    : "Consulte campanhas, públicos e modelos de e-mail."}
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
              {settings && (
                <button
                  className="act"
                  onClick={settings}
                  disabled={busy}
                  aria-label="Configurações de e-mail"
                >
                  <Settings2 size={16} />
                  <span className="navCaption">Configurações</span>
                </button>
              )}
              {permissions.create && (
                <button className="act green" onClick={onNew} disabled={busy}>
                  <Plus size={16} />
                  Criar<span className="navCaption">campanha</span>
                </button>
              )}
            </div>
          )}
        </header>
        {!globalReport && (
          <nav id="wp-tabs" aria-label="E-mail marketing">
            {menu
              .filter(([v]) => accessible(v))
              .map(([key, label, Icon]) => (
                <button
                  key={key}
                  disabled={busy}
                  className="navLink"
                  aria-current={
                    key === (view === "review" ? (canWrite ? "test" : "editor") : view) ? "page" : undefined
                  }
                  onClick={() => navigate(key)}
                >
                  {key === "editor" && !canWrite ? (
                    <>
                      <Eye size={15} /> Prévia
                    </>
                  ) : (
                    <>
                      <Icon size={15} />
                      {label}
                    </>
                  )}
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
        <div id="wp-main" inert={busy && !permissions.edit} aria-busy={busy}>
          {canWrite && !permissions.edit && (view === "editor" || view === "test") && (
            <p className="hint">
              Você pode criar campanhas. Depois de salvar o rascunho, só quem tem permissão de edição poderá
              alterá-lo.
            </p>
          )}
          {(view === "overview" || view === "results" || view === "crm") && (
            <EmailReports
              view={view}
              items={data.items}
              currency={data.currency}
              includeSales={data.includeSales}
              canSend={permissions.send}
              selected={selected}
              onReport={viewReport}
              onCampaigns={() =>
                globalReport
                  ? window.location.assign("/email-marketing?aba=campaigns")
                  : navigate("campaigns")
              }
              onNew={
                permissions.create
                  ? () => (globalReport ? window.location.assign("/email-marketing?aba=editor") : onNew())
                  : undefined
              }
            />
          )}
          {view === "campaigns" && (
            <Campaigns
              data={data}
              permissions={permissions}
              onSettings={settings}
              refresh={refresh}
              onNew={onNew}
              onEdit={openDraft}
              onReport={viewReport}
              onJourney={canAutomate ? () => go("journey") : undefined}
            />
          )}
          {view === "audience" && (
            <Audience
              permissions={permissions}
              canUse={canWrite}
              listId={spec.listId}
              onSelect={(listId) => {
                if (canWrite) update({ listId });
                void refresh().catch((e) => fail(failure(e)));
              }}
              onContinue={() => go("editor")}
            />
          )}
          {view === "journey" && <Journey />}
          {view === "templates" && (
            <EmailTemplates
              templates={data.templates}
              onDelete={permissions.edit ? onDelete : undefined}
              onEditor={canWrite && permissions.create ? () => go("editor") : undefined}
              onUse={
                canWrite
                  ? (blocks) => {
                      setBlocks(blocks);
                      go("editor");
                    }
                  : undefined
              }
            />
          )}
          {view === "editor" && !canWrite && (
            <section className="panel pad stack">
              <div className="between wrap">
                <div className="row wrap">
                  <h2>{spec.name}</h2>
                  <span className="badge gray">Somente leitura</span>
                </div>
                <div className="row wrap">
                  <button className="act" onClick={() => navigate("campaigns")}>
                    <ArrowLeft size={15} /> Campanhas
                  </button>
                  {canSend && (
                    <button className="act green" onClick={() => go("review")}>
                      <Send size={15} /> Revisar envio
                    </button>
                  )}
                </div>
              </div>
              <div className="between wrap">
                <div>
                  <h3>{version(spec, index).subject || "Sem assunto"}</h3>
                  <p className="sub">{spec.preheader}</p>
                  <p className="sub">
                    Público · {data.lists.find((l) => l.id === spec.listId)?.name || "A definir"}
                  </p>
                </div>
                {spec.mode !== "none" && (
                  <div className="switches">
                    {["A", "B", "C"].map((label, k) => (
                      <button key={label} aria-pressed={index === k} onClick={() => variant(k)}>
                        Versão {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <EmailPreview blocks={version(spec, index).blocks} sender={data.settings.sender} />
            </section>
          )}
          {view === "editor" && canWrite && (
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
              onDelete={permissions.edit ? onDelete : undefined}
              onSettings={details}
              onContinue={() => go("test")}
              onSave={permissions.create ? saveTemplate : undefined}
              onTemplates={() => go("templates")}
              onTest={canSend ? () => testVersion(index) : undefined}
              variant={index}
              onVariant={spec.mode === "content" ? variant : undefined}
            />
          )}
          {(view === "test" || view === "review") && (
            <Experiment
              spec={spec}
              canWrite={canWrite}
              onTestVersion={canSend ? testVersion : undefined}
              update={(change) => {
                check(true);
                update(change);
              }}
              data={data}
              checking={checking}
              busy={busy}
              review={summary}
              final={view === "review"}
              onTest={() => go(canWrite ? "test" : "editor")}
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
        {modal === "settings" && canConfigure && (
          <EmailSettings
            settings={data.settings}
            canConfigure={canConfigure}
            onSaved={(s) => {
              setData({ ...data, settings: s });
              close();
              message("Configurações salvas.");
            }}
            onAudience={() => go("audience")}
            onClose={close}
          />
        )}
        {((modal === "new" && permissions.create) || (modal === "details" && canWrite)) && (
          <Details
            data={data}
            spec={spec}
            create={modal === "new"}
            onClose={close}
            onChange={(s) => {
              if (modal === "new") {
                close();
                // Sem edição, o primeiro salvamento encerra a criação.
                if (!permissions.edit) {
                  setDraft(undefined);
                  setSpec(s);
                  mark(true);
                  variant(0);
                  go("editor");
                  return;
                }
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
