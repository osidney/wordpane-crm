"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Package,
  FileCheck2,
  Plus,
  FileText,
  ArrowRight,
  Download,
  Link2,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { adminData } from "@/server/commerce/admin";
import { manage } from "@/server/commerce/actions";
import {
  cycleLabels,
  stateLabels,
  amount,
  localDay,
  emptyPlan,
  standardText,
  type Model,
  type Plan,
} from "@/lib/commerce";
import { PlanEditor, ModelEditor, IssueEditor, type Draft } from "./editors";
import s from "./admin.module.css";

type Data = Awaited<ReturnType<typeof adminData>>;
type Row = Data["contracts"][number];
type Target = "cancelled" | "ended" | "active";
const changes = {
  cancelled: "Cancelar contrato",
  ended: "Encerrar contrato",
  active: "Ativar contrato",
};
const modelDefault = { id: "", name: "", revision: 0, body: standardText };
const planDefault = { id: "", data: emptyPlan, published: false };
const lastDay = (date: string) =>
  localDay(new Date(Date.parse(date) - 86400000).toISOString());
const outline = buttonVariants({ variant: "outline", size: "sm" });
function SignatureLink({ id }: { id: string }) {
  const [result, setResult] = useState("");
  async function copy() {
    const url = new URL("/portal", window.location.origin);
    url.searchParams.set("guia", "contratos");
    url.searchParams.set("contrato", id);
    try {
      await navigator.clipboard.writeText(url.href);
      setResult("ok");
    } catch {
      setResult(url.href);
    }
  }
  return (
    <>
      <Button variant="outline" size="sm" onClick={copy}>
        <Link2 size={14} />
        Copiar link de assinatura
      </Button>
      {result === "ok" ? (
        <small role="status">
          Link copiado. O gestor deve entrar no portal para assinar.
        </small>
      ) : result ? (
        <input
          aria-label="Link de assinatura"
          style={{ minWidth: 0, maxWidth: "100%" }}
          value={result}
          readOnly
          onFocus={(e) => e.target.select()}
        />
      ) : null}
    </>
  );
}
export function CommerceAdmin({
  data,
  contracts,
  today,
}: {
  data: Data;
  contracts: boolean;
  today: string;
}) {
  const router = useRouter();
  const [modelTab, showModels] = useState(false),
    [query, search] = useState(""),
    [status, filter] = useState(""),
    [page, go] = useState(1);
  const [plan, setPlan] = useState<Plan>(planDefault),
    [model, setModel] = useState<Model>(modelDefault);
  const [draft, setDraft] = useState<Draft>({
    contactId: "",
    planId: "",
    start: today,
  });
  const [row, select] = useState<Row>(),
    [change, setChange] = useState<Target>("active");
  const [mode, open] = useState<
    "model" | "plan" | "issue" | "history" | "change" | null
  >(null);
  const [busy, wait] = useState(false),
    [error, report] = useState(""),
    [notice, tell] = useState("");
  function close() {
    if (!busy) {
      open(null);
      report("");
    }
  }
  function switchView(value: boolean) {
    showModels(value);
    search("");
    filter("");
    go(1);
    tell("");
  }
  function issue(c?: Row) {
    setDraft({
      contactId: c?.contact_id ?? "",
      planId: c?.plan_id ?? "",
      start: today,
      ...(c?.state === "requested"
        ? { approval: c.id }
        : c
          ? { parent: c.id }
          : {}),
    });
    select(c);
    open("issue");
  }
  function update(c: Row, state: Target) {
    select(c);
    setChange(state);
    open("change");
  }
  async function save() {
    if (busy) return;
    wait(true);
    report("");
    try {
      const result = await manage(
        mode === "model"
          ? {
              kind: "model",
              id: model.id || undefined,
              name: model.name,
              body: model.body,
            }
          : mode === "plan"
            ? {
                kind: "plan",
                id: plan.id || undefined,
                data: plan.data,
                published: plan.published,
              }
            : mode === "issue"
              ? { kind: "issue", ...draft }
              : { kind: "change", id: row!.id, state: change },
      );
      if (result) report(result);
      else {
        open(null);
        tell(
          mode === "issue"
            ? "Contrato disponível para aceite no portal."
            : "Alterações salvas.",
        );
        go(1);
        router.refresh();
      }
    } catch {
      report(
        "Não foi possível salvar. Atualize a página e confira a situação.",
      );
    } finally {
      wait(false);
    }
  }
  const primary = contracts ? "Contratos" : "Serviços e planos";
  const title =
    mode === "plan"
      ? plan.id
        ? "Editar plano"
        : "Novo plano"
      : mode === "model"
        ? model.id
          ? "Editar modelo"
          : "Novo modelo"
        : mode === "history"
          ? "Histórico do contrato"
          : mode === "change"
            ? changes[change]
            : draft.parent
              ? "Novo aditivo"
              : draft.approval
                ? "Revisar solicitação"
                : "Novo contrato";
  const match = (value: string) =>
    value
      .toLocaleLowerCase("pt-BR")
      .includes(query.trim().toLocaleLowerCase("pt-BR"));
  const rows = modelTab
    ? data.models.filter((m) => match(m.name))
    : contracts
      ? data.contracts.filter(
          (c) =>
            (!status || status === c.state) &&
            match([c.id, c.customer, c.snapshot.name, c.external_id].join(" ")),
        )
      : data.plans.filter(
          (p) =>
            (!status || String(p.published) === status) &&
            match(p.data.name + " " + p.data.category),
        );
  const pages = Math.max(1, Math.ceil(rows.length / 12)),
    current = Math.min(page, pages);
  const Icon = contracts ? FileCheck2 : Package;
  return (
    <>
      <PageHeader
        icon={Icon}
        title={primary}
        description={
          contracts
            ? "Acompanhe solicitações, aceites e vigências dos serviços."
            : "Escolha o que aparece no catálogo do portal do cliente."
        }
        actions={
          <>
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={contracts ? "/servicos" : "/contratos"}
            >
              {contracts ? "Serviços e planos" : "Contratos"}
              <ArrowRight size={15} />
            </Link>
            <Button
              onClick={() => {
                if (modelTab) {
                  setModel(modelDefault);
                  open("model");
                } else if (contracts) issue();
                else {
                  setPlan(planDefault);
                  open("plan");
                }
              }}
              disabled={!modelTab && contracts && !data.plans.length}
            >
              <Plus size={16} />
              {modelTab
                ? "Novo modelo"
                : contracts
                  ? "Novo contrato"
                  : "Novo plano"}
            </Button>
          </>
        }
      />
      <nav className="wp-section-tabs" aria-label={contracts ? "Seções de contratos" : "Seções de serviços"}>
          <button aria-pressed={!modelTab} onClick={() => switchView(false)}>
            {contracts ? <FileCheck2 size={16} /> : <Package size={16} />} {primary}
          </button>
          <button aria-pressed={modelTab} onClick={() => switchView(true)}>
            <FileText size={16} /> Modelos de contrato
          </button>
      </nav>
      <div className={s.toolbar}>
        <input
          type="search"
          value={query}
          placeholder={
            contracts && !modelTab
              ? "Buscar cliente ou serviço"
              : "Buscar por nome"
          }
          aria-label="Pesquisar"
          onChange={(e) => {
            search(e.target.value);
            go(1);
          }}
        />
        {!modelTab && (
          <select
            value={status}
            aria-label="Situação"
            onChange={(e) => {
              filter(e.target.value);
              go(1);
            }}
          >
            <option value="">Todas as situações</option>
            {Object.entries(
              contracts ? stateLabels : { true: "Publicado", false: "Interno" },
            ).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
        )}
      </div>
      {notice && (
        <p role="status" className={s.notice}>
          {notice}
        </p>
      )}
      {!rows.length ? (
        <div className={s.empty}>
          {status || query
            ? "Nenhum resultado para os filtros aplicados."
            : modelTab
              ? "Crie um modelo para reutilizar cláusulas personalizadas nos planos."
              : contracts
                ? data.plans.length
                  ? "Nenhum contrato registrado."
                  : "Crie um plano em Serviços e planos para emitir o primeiro contrato."
                : "Adicione um plano e publique quando quiser oferecê-lo aos clientes."}
        </div>
      ) : (
        <section className={s.grid}>
          {rows.slice((current - 1) * 12, current * 12).map((c) =>
            "revision" in c ? (
              <article className={s.card} key={c.id}>
                <div className={s.row}>
                  <span className={s.icon}>
                    <FileText size={18} />
                  </span>
                  <h2>{c.name}</h2>
                </div>
                <p className="line-clamp-3">{c.body}</p>
                <div className={s.actions}>
                  <span className={s.badge}>Versão {c.revision}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setModel(c);
                      open("model");
                    }}
                  >
                    Editar modelo
                  </Button>
                </div>
              </article>
            ) : "published" in c ? (
              <article className={s.card} key={c.id}>
                <div className={s.row}>
                  <span className={s.icon}>
                    {c.data.icon || <Package size={18} />}
                  </span>
                  <div className="flex-1">
                    <h2>{c.data.name}</h2>
                    <small>{c.data.category}</small>
                  </div>
                  <span className={s.badge + " " + (c.published ? s.live : "")}>
                    {c.published ? "Publicado" : "Interno"}
                  </span>
                </div>
                <p className="line-clamp-3">{c.data.description}</p>
                <div className={s.meta}>
                  <div>
                    <small>{cycleLabels[c.data.cycle]}</small>
                    <strong>
                      {c.data.mode === "quote"
                        ? "Sob consulta"
                        : amount(c.data.price)}
                    </strong>
                  </div>
                  <div>
                    <small>Vigência</small>
                    <strong>{c.data.term} meses</strong>
                  </div>
                </div>
                <div className={s.actions}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPlan({
                        ...c,
                        id: "",
                        published: false,
                        data: { ...c.data, name: c.data.name + " (cópia)" },
                      });
                      open("plan");
                    }}
                  >
                    Duplicar
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      setPlan(c);
                      open("plan");
                    }}
                  >
                    Editar plano
                  </Button>
                </div>
              </article>
            ) : (
              <article className={s.card} key={c.id}>
                <div className={s.row}>
                  <span className={s.icon}>
                    <FileCheck2 size={18} />
                  </span>
                  <div className="flex-1">
                    <h2>{c.customer}</h2>
                    <small>{c.snapshot.name}</small>
                  </div>
                  <span
                    className={
                      s.badge + " " + (c.state === "active" ? s.live : "")
                    }
                  >
                    {stateLabels[c.state]}
                  </span>
                </div>
                <small>
                  {c.is_renewal
                    ? "Renovação"
                    : c.parent_id
                      ? "Aditivo"
                      : "Contrato"}{" "}
                  #{c.id.slice(0, 8)}
                  {c.external_id && " · Pedido #" + c.external_id}
                </small>
                <div className={s.meta}>
                  <div>
                    <small>{cycleLabels[c.snapshot.cycle]}</small>
                    <strong>
                      {c.snapshot.price
                        ? amount(c.snapshot.price)
                        : "Sob consulta"}
                    </strong>
                  </div>
                  <div>
                    <small>Fim da vigência</small>
                    <strong>{lastDay(c.ends_on)}</strong>
                  </div>
                </div>
                <div className={s.row}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      select(c);
                      open("history");
                    }}
                  >
                    Histórico
                  </Button>
                  {c.has_pdf && c.state === "pending" && c.ends_on > today && (
                    <SignatureLink id={c.id} />
                  )}
                  {c.has_pdf && (
                    <a className={outline} href={"/contratos/" + c.id + "/pdf"}>
                      <Download size={14} /> PDF
                    </a>
                  )}
                </div>
                {c.state !== "ended" && c.state !== "cancelled" && (
                  <div className={s.actions}>
                    <Button
                      variant="ghost"
                      className="text-destructive"
                      size="sm"
                      onClick={() =>
                        update(c, c.state === "active" ? "ended" : "cancelled")
                      }
                    >
                      {c.state === "active" ? "Encerrar" : "Cancelar"}
                    </Button>
                    {c.state === "requested" && (
                      <Button size="sm" onClick={() => issue(c)}>
                        Revisar solicitação
                      </Button>
                    )}
                    {c.state === "accepted" &&
                      c.starts_on <= today &&
                      c.ends_on > today && (
                        <Button size="sm" onClick={() => update(c, "active")}>
                          Ativar
                        </Button>
                      )}
                    {c.state === "active" && (
                      <Button size="sm" onClick={() => issue(c)}>
                        Criar aditivo
                      </Button>
                    )}
                  </div>
                )}
              </article>
            ),
          )}
        </section>
      )}
      {pages > 1 && (
        <div className={s.row}>
          <PageControls page={current} pages={pages}
            previous={<Button
            variant="outline"
            disabled={current === 1}
            onClick={() => go(current - 1)}
          ><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button
            variant="outline"
            disabled={current === pages}
            onClick={() => go(current + 1)}
          ><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </div>
      )}
      {mode && (
        <CrmDialog
          icon={mode === "model" ? FileText : Icon}
          title={title}
          description={
            mode === "plan" || mode === "model" ? primary : row?.customer
          }
          onClose={close}
          busy={busy}
          stable={mode === "plan"}
          wide={mode === "plan" || mode === "model"}
          footer={
            <>
              {error && (
                <span
                  role="alert"
                  className="flex-auto text-sm text-destructive"
                >
                  {error}
                </span>
              )}
              <Button variant="outline" disabled={busy} onClick={close}>
                {mode === "history" ? "Fechar" : "Voltar"}
              </Button>
              {mode !== "history" && (
                <Button form="commerce-save" type="submit" disabled={busy}>
                  {busy
                    ? "Salvando…"
                    : mode === "issue"
                      ? "Disponibilizar para aceite"
                      : mode === "change"
                        ? "Confirmar"
                        : "Salvar"}
                </Button>
              )}
            </>
          }
        >
          <form
            id="commerce-save"
            onSubmit={(e) => {
              e.preventDefault();
              if (mode !== "history") void save();
            }}
            className={s.form}
          >
            {mode === "plan" ? (
              <PlanEditor
                p={plan.data}
                set={(data) => setPlan({ ...plan, data })}
                models={data.models}
                published={plan.published}
                publish={(published) => setPlan({ ...plan, published })}
              />
            ) : mode === "model" ? (
              <ModelEditor model={model} onChange={setModel} />
            ) : mode === "issue" ? (
              <IssueEditor d={draft} set={setDraft} plans={data.plans} />
            ) : (
              row && (
                <div className={s.wide + " grid gap-3"}>
                  <strong>{row.snapshot.name}</strong>
                  <p>Contrato {row.id}</p>
                  <p>
                    Vigência de {localDay(row.starts_on)} até{" "}
                    {lastDay(row.ends_on)}.{" "}
                    {row.snapshot.minimum
                      ? "Permanência até " + lastDay(row.minimum_until) + "."
                      : "Sem permanência mínima."}
                  </p>
                  {row.parent_id && (
                    <p>
                      {row.is_renewal ? "Renovação de " : "Aditivo a "}
                      {row.parent_id}
                    </p>
                  )}
                  {mode === "change" ? (
                    <p className={s.notice}>
                      {change === "active"
                        ? "Confirme que o serviço está disponível para o cliente."
                        : "Revise também cobranças e assinaturas no Financeiro. O encerramento no CRM não estorna pagamentos."}
                    </p>
                  ) : (
                    row.history.map((h, i) => (
                      <div key={i} className={s.meta}>
                        <strong>{stateLabels[h.state]}</strong>
                        <small>
                          {new Date(h.date).toLocaleString("pt-BR", {
                            timeZone: "America/Sao_Paulo",
                          })}
                        </small>
                        <span>{h.actor}</span>
                      </div>
                    ))
                  )}
                </div>
              )
            )}
          </form>
        </CrmDialog>
      )}
    </>
  );
}
