"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  type PlanData,
  type Model,
  cycleLabels,
  amount,
  minimumTotal,
  variables,
  standardText,
} from "@/lib/commerce";
import { listExternal, searchClients } from "@/server/commerce/actions";
import s from "./admin.module.css";

export function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={s.field + " " + (wide ? s.wide : "")}>
      {label}
      {children}
    </label>
  );
}
export function Money({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        max="9999999.99"
        step="0.01"
        defaultValue={value / 100}
        onChange={(e) => onChange(Math.round(Number(e.target.value) * 100))}
      />
    </Field>
  );
}
export function ModelEditor({
  model,
  onChange,
}: {
  model: Model;
  onChange: (v: Model) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <Field wide label="Nome do modelo">
        <input
          maxLength={120}
          required
          value={model.name}
          onChange={(e) => onChange({ ...model, name: e.target.value })}
        />
      </Field>
      <p className={s.hint + " " + s.wide}>
        Os dados das partes, do plano, dos valores e dos prazos já aparecem no
        início do contrato. Revise as cláusulas antes de publicar o serviço.
      </p>
      <Field wide label="Cláusulas">
        <textarea
          rows={10}
          ref={ref}
          required
          maxLength={30000}
          value={model.body}
          onChange={(e) => onChange({ ...model, body: e.target.value })}
        />
      </Field>
      <label className={s.field + " " + s.wide}>
        Inserir variável
        <select
          value=""
          onChange={(e) => {
            if (!e.target.value || !ref.current) return;
            const input = ref.current,
              start = input.selectionStart,
              token = "{{" + e.target.value + "}}";
            onChange({
              ...model,
              body:
                model.body.slice(0, start) +
                token +
                model.body.slice(input.selectionEnd),
            });
            requestAnimationFrame(() => {
              input.focus();
              input.setSelectionRange(
                start + token.length,
                start + token.length,
              );
            });
          }}
        >
          <option value="">Escolha um campo</option>
          {variables.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </label>
      <div className={s.wide}>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            onChange({
              ...model,
              body: model.body
                ? model.body + "\n\n" + standardText
                : standardText,
            })
          }
        >
          Adicionar texto básico
        </Button>
      </div>
    </>
  );
}

export function PlanEditor({
  p,
  set,
  models,
  published,
  publish,
}: {
  p: PlanData;
  set: (v: PlanData) => void;
  models: Model[];
  published: boolean;
  publish: (v: boolean) => void;
}) {
  const [tab, go] = useState(0);
  const [base, setBase] = useState(() =>
    Math.round((p.price * 100) / (100 - p.discount)),
  );
  function line(key: keyof PlanData, label: string, long = false) {
    const props = {
      value: String(p[key]),
      onChange: (e: { target: { value: string } }) =>
        set({ ...p, [key]: e.target.value }),
    };
    return (
      <Field label={label} wide={long}>
        {long ? (
          <textarea
            rows={3}
            maxLength={key === "cancellation" ? 2000 : 3000}
            {...props}
          />
        ) : (
          <input {...props} maxLength={key === "icon" ? 12 : 200} />
        )}
      </Field>
    );
  }
  function check(key: keyof PlanData, label: string) {
    return (
      <label className={s.row + " " + s.wide}>
        <input
          type="checkbox"
          checked={!!p[key]}
          onChange={(e) => set({ ...p, [key]: e.target.checked })}
        />
        {label}
      </label>
    );
  }
  function select(
    key: keyof PlanData,
    label: string,
    options: Record<string, string>,
  ) {
    return (
      <Field label={label}>
        <select
          value={String(p[key])}
          onChange={(e) => set({ ...p, [key]: e.target.value })}
        >
          {Object.entries(options).map(([k, t]) => (
            <option value={k} key={k}>
              {t}
            </option>
          ))}
        </select>
      </Field>
    );
  }
  return (
    <>
      <div className={s.tabs}>
        {["Geral", "Preço", "Contrato", "Fiscal", "Automações"].map(
          (title, i) => (
            <button
              key={title}
              type="button"
              aria-pressed={i === tab}
              onClick={() => go(i)}
            >
              {title}
            </button>
          ),
        )}
      </div>
      {tab === 0 && (
        <>
          {line("name", "Nome do serviço")}
          {line("category", "Categoria")}
          {line("icon", "Ícone ou emoji")}
          {select("mode", "Contratação", {
            direct: "Direta com aceite",
            approval: "Sujeita à aprovação",
            quote: "Solicitação de orçamento",
          })}
          {line("description", "Descrição", true)}
          {line("benefits", "Benefícios e recursos incluídos", true)}
          <label className={s.row + " " + s.wide}>
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => publish(e.target.checked)}
            />
            Disponibilizar para contratação no portal
          </label>
          {check("featured", "Destacar no catálogo")}
        </>
      )}
      {tab === 1 && (
        <>
          {select("cycle", "Periodicidade", cycleLabels)}
          <Money
            label="Preço antes do desconto (R$)"
            value={base}
            onChange={(price) => {
              setBase(price);
              set({
                ...p,
                price: Math.round((price * (100 - p.discount)) / 100),
              });
            }}
          />
          <Field label="Desconto no período (%)">
            <input
              type="number"
              min={0}
              max={99}
              value={p.discount}
              onChange={(e) => {
                const discount = Math.max(
                  0,
                  Math.min(99, Number(e.target.value)),
                );

                set({
                  ...p,
                  discount,
                  price: Math.round((base * (100 - discount)) / 100),
                });
              }}
            />
          </Field>
          <Field label="Dias de teste">
            <input
              type="number"
              min={0}
              max={365}
              value={p.trialDays}
              onChange={(e) => set({ ...p, trialDays: Number(e.target.value) })}
            />
          </Field>
          <Money
            label="Taxa de implantação (R$)"
            value={p.setup}
            onChange={(setup) => set({ ...p, setup })}
          />
          <p className={s.hint + " " + s.wide}>
            O teste adia a primeira cobrança do serviço e faz parte da vigência.
            A implantação vence na emissão. Para orçamentos, defina o valor ao
            aprovar a solicitação.
          </p>
          <strong className={s.notice + " " + s.wide}>
            Preço final por período · {amount(p.price)}
            <br />
            Compromisso mínimo com implantação · {amount(minimumTotal(p))}
          </strong>
        </>
      )}
      {tab === 2 && (
        <>
          {select("templateId", "Modelo de contrato", {
            "": "Condições gerais",
            ...Object.fromEntries(
              models.map((m) => [m.id, m.name + " · v" + m.revision]),
            ),
          })}
          <Field label="Vigência (meses)">
            <input
              type="number"
              min="1"
              max="120"
              value={p.term || ""}
              onChange={(e) => set({ ...p, term: Number(e.target.value) })}
            />
          </Field>
          <Field label="Permanência mínima (meses)">
            <input
              type="number"
              min="0"
              max={p.term}
              value={p.minimum}
              onChange={(e) => set({ ...p, minimum: Number(e.target.value) })}
            />
          </Field>
          {line("adjustment", "Condições de reajuste")}
          {line("cancellation", "Condições de cancelamento", true)}
          {check(
            "autoRenew",
            "Preparar renovação 30 dias antes do término, sujeita a novo aceite",
          )}
        </>
      )}
      {tab === 3 && (
        <>
          {select("fiscalProvider", "Emissor de NFS-e", {
            nacional: "Emissor Nacional · A1",
            asaas: "Asaas",
            notaas: "Notaas",
          })}
          {select("fiscalRule", "Quando emitir", {
            manual: "Manualmente",
            payment: "Após pagamento",
            service: "Na prestação do serviço",
          })}
          {line("fiscalCode", p.fiscalProvider === "nacional" ? "Código nacional do serviço (6 dígitos)" : "Código de serviço")}
          {line("fiscalDescription", "Descrição fiscal")}
          {check("fiscalReview", "Exigir revisão antes da emissão")}
          <p className={s.hint + " " + s.wide}>
            {p.fiscalProvider === "nacional"
              ? "Use o mesmo código da configuração fiscal. A emissão após o pagamento segue o modo escolhido no módulo de notas fiscais."
              : "A emissão depende do módulo fiscal e da configuração do provedor."}{" "}
            Confirme o enquadramento com a contabilidade.
          </p>
        </>
      )}
      {tab === 4 && (
        <>
          {check(
            "automatic",
            "Ativar o serviço automaticamente após confirmação do pagamento",
          )}
          {check("createTask", "Criar tarefa de implantação")}
          {check("createLead", "Criar negociação no funil")}
          {check("welcome", "Exibir boas-vindas no portal ao ativar o serviço")}
          <p className={s.hint + " " + s.wide}>
            A geração de cobranças é configurada separadamente em Contratos.
            Serviços externos vinculados não geram nova cobrança.
          </p>
        </>
      )}
    </>
  );
}

export type Draft = {
  contactId: string;
  planId: string;
  start: string;
  external?: string;
  externalPage?: number;
  parent?: string;
  approval?: string;
  price?: number;
};
export function IssueEditor({
  d,
  set,
  plans,
}: {
  d: Draft;
  set: (v: Draft) => void;
  plans: { id: string; data: PlanData }[];
}) {
  const [query, q] = useState(""),
    [contacts, results] = useState<Awaited<ReturnType<typeof searchClients>>>(
      [],
    ),
    [external, show] = useState<Awaited<ReturnType<typeof listExternal>>>(),
    [busy, wait] = useState(false),
    [feedback, say] = useState("");
  async function lookup(page: number) {
    wait(true);
    say("");
    try {
      if (!page) {
        const list = await searchClients(query);
        if (!list.some((c) => c.id === d.contactId)) {
          set({ ...d, contactId: "", external: undefined });
          show(undefined);
        }
        results(list);
        if (!list.length) say("Nenhum contato encontrado.");
      } else {
        const data = await listExternal(d.contactId, page);
        show(data);
        set({ ...d, external: undefined, externalPage: page });
        if (!data?.items.length)
          say(
            data
              ? "Não há serviços vinculados ao contato nesta página."
              : "Não foi possível consultar os serviços.",
          );
      }
    } catch {
      say("Não foi possível concluir a consulta.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {!d.parent && !d.approval && (
        <>
          <div className={s.row + " " + s.wide}>
            <label className={s.field + " flex-1"}>
              Buscar contato
              <input
                value={query}
                placeholder="Nome ou telefone"
                onChange={(e) => q(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void lookup(0);
                  }
                }}
              />
            </label>
            <Button
              type="button"
              className="self-end"
              disabled={busy}
              onClick={() => lookup(0)}
            >
              Buscar
            </Button>
          </div>
          <Field wide label="Contato">
            <select
              required
              disabled={busy}
              value={d.contactId}
              onChange={(e) => {
                set({ ...d, contactId: e.target.value, external: undefined });
                show(undefined);
                say("");
              }}
            >
              <option value="">Selecione um resultado</option>
              {contacts.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name} · {c.phone}
                </option>
              ))}
            </select>
          </Field>
          {d.contactId && (
            <div className={s.wide}>
              <Button
                type="button"
                variant="outline"
                className="max-w-full whitespace-normal"
                disabled={busy}
                onClick={() => lookup(1)}
              >
                Consultar serviços já contratados
              </Button>
            </div>
          )}
          {external?.items.length ? (
            <>
              <Field wide label="Vincular pedido existente sem nova cobrança">
                <select
                  disabled={busy}
                  value={d.external ?? ""}
                  onChange={(e) =>
                    set({ ...d, external: e.target.value || undefined })
                  }
                >
                  <option value="">Novo serviço</option>
                  {external.items.map((o) => (
                    <option key={o.id} value={o.id}>
                      #{o.id} · {o.name}
                    </option>
                  ))}
                </select>
              </Field>
              {external.pages > 1 && (
                <div className={s.row}>
                  <PageControls page={d.externalPage || 1}
                    previous={<Button
                    type="button"
                    disabled={busy || (d.externalPage || 1) <= 1}
                    onClick={() => lookup((d.externalPage || 1) - 1)}
                  ><PageLeft aria-hidden/><span>Anterior</span></Button>}
                    next={<Button
                    type="button"
                    disabled={busy || (d.externalPage || 1) >= external.pages}
                    onClick={() => lookup((d.externalPage || 1) + 1)}
                  ><span>Próxima</span><PageRight aria-hidden/></Button>} />
                </div>
              )}
            </>
          ) : null}
          {feedback && (
            <p className={s.wide} role="status">
              {feedback}
            </p>
          )}
        </>
      )}
      <Field wide label="Serviço e plano">
        <select
          required
          disabled={!!d.approval}
          value={d.planId}
          onChange={(e) =>
            set({ ...d, planId: e.target.value, price: undefined })
          }
        >
          <option value="">Selecione um plano</option>
          {plans.map((p) => (
            <option value={p.id} key={p.id}>
              {p.data.name} · {cycleLabels[p.data.cycle]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Início da vigência">
        <input
          type="date"
          required
          value={d.start}
          onChange={(e) => set({ ...d, start: e.target.value })}
        />
      </Field>
      <Money
        key={d.planId}
        label="Preço acordado (R$)"
        value={d.price ?? plans.find((p) => p.id === d.planId)?.data.price ?? 0}
        onChange={(price) => set({ ...d, price })}
      />
      <p className={s.notice + " " + s.wide}>
        {d.parent
          ? "O aditivo ficará vinculado ao original e terá seu próprio aceite. Não será cobrado novamente."
          : d.external
            ? "O pedido existente será vinculado sem nova cobrança."
            : "O documento ficará disponível no portal para leitura e aceite do gestor."}
      </p>
    </>
  );
}
