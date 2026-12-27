"use client";
import {SegmentSelector} from "@/components/label-segments"
import {LabelSelector} from "@/components/contact-labels"
import { useDraftGuard } from "@/components/ui/use-draft-guard";
import { MaskedInput } from "@/components/ui/masked-input";
import { InteractiveFields,blankCard } from "@/components/inbox/interactive-fields";
import { LinkedText } from "@/components/inbox/linked-text";
import { VariableInput } from "@/components/ui/message-variables";
import { campaignVariables, previewCampaignText } from "@/lib/campaign-variables";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { VariationSuggestion } from "./experiment";
import { experimentGoals, type ExperimentGoal } from "@/lib/campaign-report";
import { DeliveryControls } from "./delivery-controls";
import { cadence, defaultCadence, deliveryRules } from "@/lib/wa-campaign";
import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, CalendarClock, CheckCheck, ListChecks, Megaphone, MessageCircle, Radio, Save, Send, Users, type LucideIcon } from "lucide-react";
import { CampaignMediaField } from "./media-field";
import { ConsentReview } from "./consent-review";
import { ContactPicker } from "./contact-picker";
import { PageHeader } from "@/components/ui/page-header";
import { StageBadge } from "@/components/pipeline/stage-badge";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  emptySegment,
  type Spec,
  type Content,
  type Filters,
} from "@/lib/wa-campaign";
import { countVariables, renderBody } from "@/lib/templates";
import {
  request,
  type Overview,
  type Preview,
  type CampaignRow,
} from "./types";
function newText(): Content {
  return { kind: "text", body: "", actions: false, booking: false };
}
export function FilterFields({
  data,
  value,
  onChange,
}: {
  data: Overview;
  value: Filters;
  onChange: (f: Filters) => void;
}) {
  const update = (v: Partial<Filters>) => onChange({ ...value, ...v });
  return (
    <div className="campaign-fields campaign-audience-filters"><label>Etiqueta<LabelSelector value={value.label??""} onChange={label=>update({label:label||undefined})}/></label>
      <label>Segmento dinâmico<SegmentSelector unrestricted value={value.segment??""} onChange={segment=>update({segment:segment||undefined})}/></label>
      <label>
        Funil de vendas
        <select
          value={value.funnel}
          onChange={(e) => update({ funnel: e.target.value, stage: "" })}
        >
          <option value="">Todos os funis</option>
          {Array.from(
            new Map(data.stages.map((s) => [s.funnel, s.funnel_name])),
          ).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Etapa
        <select
          value={value.stage}
          onChange={(e) => update({ stage: e.target.value })}
        >
          <option value="">Todas as etapas</option>
          {data.stages
            .filter((s) => !value.funnel || s.funnel === value.funnel)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        Responsável
        <select
          value={value.owner}
          onChange={(e) => update({ owner: e.target.value })}
        >
          <option value="">Toda a equipe</option>
          {data.owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Serviço de interesse
        <input
          value={value.service}
          onChange={(e) => update({ service: e.target.value })}
        />
      </label>
      <label>
        Dias sem interação
        <input
          type="number"
          min={0}
          max={730}
          value={value.idle}
          onChange={(e) => update({ idle: Number(e.target.value) })}
        />
      </label>
    </div>
  );
}
function MessageFields({
  data,
  sender,
  value,
  onChange,
  showPreview = true,
}: {
  data: Overview;
  sender: string;
  value: Content;
  onChange: (v: Content) => void;
  showPreview?: boolean;
}) {
  const official = sender === "meta";
  const model =
    value.kind === "meta"
      ? data.official.find((m) => m.id === value.model)
      : null;
  return (
    <div className="space-y-3">
      <label>
        Formato e modelo
        <select
          value={"model" in value ? value.model : value.kind}
          onChange={(e) => {
            const id = e.target.value;
            if (sender.startsWith("uaz:") && id === "catalog-carousel") {
              onChange({kind:"interactive",model:id,data:{type:"carousel",text:"",cards:[blankCard(),blankCard()]}});
              return;
            }
            if (!official && id === "media") {
              onChange({ kind: "media", assetId: "", fileName: "", caption: "" });
              return;
            }
            if (!official && id === "poll") {
              onChange({ kind: "poll", question: "", choices: ["", ""], multiple: false });
              return;
            }
            if (id === "text") {
              onChange(newText());
              return;
            }
            if (official) {
              const m = data.official.find((x) => x.id === id);
              if (m)
                onChange({
                  kind: "meta",
                  model: id,
                  cards: m.cards?.map((c) => ({
                    media: "",
                    variables: Array(countVariables(c.body)).fill(
                      "{{primeiro_nome}}",
                    ),
                  })),
                  variables: Array(countVariables(m.body)).fill(
                    "{{primeiro_nome}}",
                  ),
                });
            } else {
              const m = data.models.find((x) => x.id === id);
              if (m)
                onChange({ kind: "interactive", model: id, data: m.content });
            }
          }}
        >
          {official ? (
            <option value="">Escolha um modelo aprovado</option>
          ) : (
            <>
              <option value="text">Texto personalizado</option>
              <option value="media">Imagem ou PDF</option>
              <option value="poll">Enquete</option>
              {sender.startsWith("uaz:") && <option value="catalog-carousel">Carrossel de produtos</option>}
            </>
          )}
          {official
            ? data.official.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.language}
                  {m.cards ? " · Carrossel" : ""}
                </option>
              ))
            : data.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ·{" "}
                  {m.content.type === "carousel" ? "Carrossel" : "Botões"}
                </option>
              ))}
        </select>
      </label>
      {value.kind === "interactive" && sender.startsWith("uaz:") &&
        <InteractiveFields variables={campaignVariables} draft={value.data} catalogEndpoint={"/api/uazapi/catalog?"+new URLSearchParams({account:sender.slice(4)})}
          onChange={draft=>onChange({...value,data:draft})}/>}
      {value.kind === "media" && <CampaignMediaField value={value} onChange={onChange} />}
      {value.kind === "poll" && <>
        <VariableInput label="Pergunta da enquete" options={campaignVariables} value={value.question}
          maxLength={240} change={question=>onChange({...value,question})}/>
        {value.choices.map((choice, index) => <div key={index} className="flex items-end gap-2">
          <label className="flex-1">Opção {index + 1}
            <input value={choice} maxLength={90} onChange={(e) =>
              onChange({ ...value, choices: value.choices.map((v, i) => i === index ? e.target.value : v) })} />
          </label>
          {value.choices.length > 2 && <button type="button" aria-label={`Remover opção ${index + 1}`}
            onClick={() => onChange({ ...value, choices: value.choices.filter((_, i) => i !== index) })}>Remover</button>}
        </div>)}
        {value.choices.length < 12 && <Button type="button" variant="secondary"
          onClick={() => onChange({ ...value, choices: [...value.choices, ""] })}>Adicionar opção</Button>}
        <label className="campaign-check"><input type="checkbox" checked={value.multiple}
          onChange={(e) => onChange({ ...value, multiple: e.target.checked })} />Permitir mais de uma resposta</label>
      </>}
      {value.kind === "text" && (
        <>
          <WhatsAppTextarea variables={campaignVariables}
            label="Mensagem"
            placeholder="Olá, {{primeiro_nome}}!"
            rows={3}
            maxLength={950}
            value={value.body}
            onValueChange={body => onChange({ ...value, body })}
          />
          <label className="campaign-check">
            <input
              type="checkbox"
              checked={value.actions}
              onChange={(e) =>
                onChange({ ...value, actions: e.target.checked })
              }
            />
            Botões “Quero conversar” e “Não tenho interesse”
          </label>
          <label className="campaign-check">
            <input
              type="checkbox"
              checked={value.booking}
              onChange={(e) =>
                onChange({ ...value, booking: e.target.checked })
              }
            />
            Botão para escolher horário da reunião
          </label>
        </>
      )}
      {value.kind === "meta" &&
        value.variables.map((v, i) => (
          <VariableInput key={i} label={`Variável ${i+1}`} options={campaignVariables} value={v}
            change={text=>onChange({...value,variables:value.variables.map((x,k)=>k===i?text:x)})}/>
        ))}
      {value.kind === "meta" &&
        model?.cards?.map((card, i) => {
          const fields = value.cards?.[i];
          if (!fields) return null;
          const update = (next: typeof fields) =>
            onChange({
              ...value,
              cards: value.cards?.map((c, k) => (k === i ? next : c)),
            });
          return (
            <fieldset key={i} className="space-y-2 rounded-xl border p-3">
              <legend>Cartão {i + 1}</legend>
              <label>
                {card.format === "video" ? "Vídeo" : "Imagem"} do cartão {i + 1}
                <input
                  type="url"
                  placeholder="https://"
                  value={fields.media}
                  onChange={(e) => update({ ...fields, media: e.target.value })}
                />
              </label>
              {fields.variables.map((v, k) => (
                <VariableInput key={k} label={`Variável ${k+1} do cartão ${i+1}`} options={campaignVariables}
                  value={v} change={text=>update({...fields,variables:fields.variables.map((x,n)=>n===k?text:x)})}/>
              ))}
              <p>
                {renderBody(
                  card.body,
                  fields.variables.map((v) => previewCampaignText(v)),
                )}
              </p>
              <small>{card.buttons.map((b) => b.text).join(" · ")}</small>
            </fieldset>
          );
        })}
      <p className="text-xs text-text-2">Na prévia usamos dados de exemplo. Para definir um texto caso falte um dado, use {"{{cidade|sua região}}"}. Sem alternativa, o valor fica em branco.</p>
      {showPreview && <MessagePreview data={data} value={value} />}

    </div>
  );
}
function MessagePreview({ data, value }: { data: Overview; value: Content }) {
  const model = value.kind === "meta" ? data.official.find((m) => m.id === value.model) : null;
  return (
      <div className="campaign-bubble campaign-editor-preview">
        <p className="whitespace-pre-wrap break-words">
          <LinkedText whatsapp text={value.kind === "text"
            ? previewCampaignText(value.body || "A primeira mensagem aparecerá aqui.")
            : value.kind === "meta"
              ? renderBody(
                  model?.body || "",
                  value.variables.map((v) => previewCampaignText(v)),
                )
              : value.kind === "interactive" ? previewCampaignText(value.data.text)
              : value.kind === "media" ? [value.fileName, previewCampaignText(value.caption)].filter(Boolean).join(" · ")
              : previewCampaignText(value.question || "Enquete")} />
        </p>
        {value.kind === "poll" && value.choices.filter(Boolean).map((choice, i) => <b key={i}>{choice}</b>)}
        {value.kind === "interactive" &&
          (value.data.type === "buttons"
            ? value.data.buttons.map((b) => <b key={b.id}>{b.text}</b>)
            : value.data.cards.map((c, i) => (
                <div className="rounded-lg border p-2" key={i}>
                  <p className="whitespace-pre-wrap break-words"><LinkedText whatsapp text={previewCampaignText(c.text)} /></p>
                  {c.buttons.map((b) => (
                    <b key={b.id}>{b.text}</b>
                  ))}
                </div>
              )))}
        {value.kind === "text" && (
          <>
            {value.actions && <b>Quero conversar · Não tenho interesse</b>}
            {value.booking && <b>Agendar reunião</b>}
            <small>Para sair das campanhas, responda SAIR.</small>
          </>
        )}
      </div>
  );
}
function EditorSection({ id, title, icon: Icon, children }: { id: string; title: string; icon: LucideIcon; children: ReactNode }) {
  return <section className="campaign-editor-card" aria-labelledby={id}>
    <header><span className="campaign-editor-icon"><Icon aria-hidden /></span><h2 id={id} tabIndex={-1}>{title}</h2></header>
    <div className="campaign-editor-card-body">{children}</div>
  </section>;
}
export function Editor({
  data,
  row,
  canSuggest,
  canCompareSales,
  close,
  refresh,
}: {
  data: Overview;
  row: CampaignRow | null;
  canSuggest: boolean;
  canCompareSales: boolean;
  close: () => void;
  refresh: () => void;
}) {
  const initial = data.connections[0]?.id || "";
  const blank = (sender: string): Content =>
    sender === "meta" ? { kind: "meta", model: "", variables: [] } : newText();
  const [s, set] = useState<Spec>(
      row?.spec ? { ...row.spec, cadence: row.spec.cadence ?? defaultCadence } : {
        cadence: defaultCadence,
        name: "",
        sender: initial,
        filters: emptySegment,
        first: blank(initial),
        follow: null,
        hours: 24,
      },
    ),
    [id, setId] = useState<string | null>(row?.id ?? null),
    [revision, setRevision] = useState(row?.revision),
    [consentRevision, refreshContacts] = useState(0),
    [p, setP] = useState<Preview | null>(null),
    [when, setWhen] = useState(row?.spec?.startsAt ? "later" : "now"),
    [date, setDate] = useState(() => {
      if (!row?.spec?.startsAt) return "";
      const start = new Date(row.spec.startsAt);
      return new Date(start.getTime() - start.getTimezoneOffset() * 60000).toISOString().slice(0,16);
    }),
    [test, setTest] = useState(""),
    [testVariant, setTestVariant] = useState(1),
    [previewVariant, setPreviewVariant] = useState(0),
    [busy, B] = useState(false),
    [notice, N] = useState(""),
    [confirmTest, setConfirmTest] = useState(false),
    [testError, setTestError] = useState("");
  const guard = useDraftGuard(JSON.stringify([s,when,date]));
  const update = (v: Partial<Spec>) => {
    set({ ...s, ...v });
    setP(null);
    N("");
  };
  const run = async (fn: () => Promise<void>) => {
    B(true);
    N("");
    try {
      await fn();
    } catch (e) {
      N(e instanceof Error ? e.message : "Falha na operação.");
    } finally {
      B(false);
    }
  };
  async function save() {
    if (s.alternatives?.some(({ quantity }) => !Number.isInteger(quantity) || quantity < 1))
      throw Error("Informe uma quantidade inteira de contatos para cada variação.");
    if (when === "later" && !s.startsAt) throw Error("Informe a data e a hora de início.");
    if (s.deliveryRules && !deliveryRules.safeParse(s.deliveryRules).success) throw Error("Confira os limites e selecione pelo menos um dia com horário final posterior ao inicial.");
    if (!cadence.safeParse(s.cadence).success) throw Error("Informe de 1 a 10.000 mensagens por lote e de 1 a 10.080 minutos de pausa.");
    const r = await request<{ id: string; revision: string }>("", { op: "save", id, spec: s, revision });
    guard.saved();
    setId(r.id);
    setRevision(r.revision);
    refresh();
    return r.id;
  }
  const account = data.connections.find((c) => c.id === s.sender);
  const alternatives = s.alternatives ?? [];
  const selectedPreview = Math.min(previewVariant, alternatives.length);
  const balanced = s.distribution === "balanced" || (!s.distribution && !alternatives.length);
  const goal = canCompareSales ? s.goal ?? "replies" : "replies";
  function addAlternative(message: Content) {
    if (alternatives.length >= 4) return;
    update({
      distribution: balanced ? "balanced" : "manual",
      alternatives: [...alternatives, { quantity: 1, message }],
    });
    setPreviewVariant(alternatives.length + 1);
  }
  const selectedTestVariant = Math.min(testVariant, alternatives.length + 1);
  function changeAlternative(index: number, values: Partial<(typeof alternatives)[number]>) {
    update({ alternatives: alternatives.map((group, i) => i === index ? { ...group, ...values } : group) });
  }
  async function sendTest() {
    if (busy) return;
    B(true);
    setTestError("");
    try {
      await request("", {
        op: "test",
        variant: selectedTestVariant,
        spec: s,
        phone: test.replace(/\D/g, ""),
      });
      setConfirmTest(false);
      N("Teste enviado.");
    } catch (error) {
      setTestError(error instanceof Error ? error.message : "Falha ao enviar o teste.");
    } finally {
      B(false);
    }
  }
  const reviewRef = useRef<HTMLDivElement>(null);
  const audienceStage = s.contactIds === undefined && data.stages.find(stage => stage.id === s.filters.stage);
  const audience = s.contactIds === undefined ? "Filtros de público" : s.contactIds.length + (s.contactIds.length === 1 ? " contato selecionado" : " contatos selecionados");
  const summary = [
    {id:"campaign-identity", icon:Radio, label:"Conexão", value:account?.name || "Selecionar conexão"},
    {id:"campaign-audience", icon:Users, label:"Público", value:audienceStage ? audienceStage.funnel_name : audience},
    {id:"campaign-message", icon:MessageCircle, label:"Mensagem", value:(alternatives.length ? (alternatives.length + 1) + " variações" : "Uma versão") + (s.follow ? " · Com retorno" : "")},
    {id:"campaign-schedule", icon:CalendarClock, label:"Início", value:when === "later" ? (date ? new Date(date).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}) : "Escolher data e hora") : "Após a confirmação"},
  ];
  return (
    <section className="campaign-editor">
      <PageHeader
        icon={Megaphone}
        title={row ? "Editar campanha" : "Nova campanha"}
        description={row ? row.name : "Campanha de WhatsApp"}
        actions={<Button type="button" variant="outline" size="sm" onClick={async () => { if (!busy && (await guard.mayLeave())) close(); }} disabled={busy}><ArrowLeft size={16} aria-hidden /> Voltar</Button>}
      />
      <fieldset disabled={busy} className="campaign-editor-layout">
        <div className="campaign-editor-fields campaign-panel">
        <EditorSection id="campaign-identity" title="Identificação" icon={Radio}>
        <div className="campaign-fields">
          <label>
            Nome da campanha
            <input
              placeholder="Ex.: Apresentação dos novos serviços"
              value={s.name}
              maxLength={100}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          <label>
            Conexão de saída
            <select
              value={s.sender}
              onChange={(e) =>
                update({
                  sender: e.target.value,
                  contactIds: s.contactIds ? [] : undefined,
                  first: blank(e.target.value),
                  alternatives: [],
                  follow: null,
                })
              }
            >
              <option value="">Selecione</option>
              {data.connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.provider}
                </option>
              ))}
            </select>
          </label>
        </div>
        </EditorSection>
        <EditorSection id="campaign-audience" title="Público" icon={Users}>
        {s.reactivation && <p className="rounded-xl bg-brand-tint p-3 text-sm text-brand-text">
          Reativação · Inatividade mínima de {s.reactivation.idle} dia(s) e intervalo de {s.reactivation.frequency} dia(s) desde a última campanha. As regras valem até o momento do envio.
        </p>}
        <div className="campaign-fields">
          <label>
            Destinatários da campanha
            <select
              value={s.contactIds === undefined ? "segment" : "manual"}
              onChange={(e) =>
                update({
                  contactIds: e.target.value === "manual" ? [] : undefined,
                  filters: emptySegment,
                })
              }
            >
              <option value="segment">Usar filtros de público</option>
              <option value="manual">Escolher contatos</option>
            </select>
          </label>
          {s.contactIds === undefined && (
            <label>
              Usar público salvo
              <select
                defaultValue=""
                onChange={(e) =>
                  update({
                    filters:
                      data.segments.find((f) => f.id === e.target.value)
                        ?.filters ?? emptySegment,
                  })
                }
              >
                <option value="">Personalizar público</option>
                {data.segments.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {s.contactIds !== undefined ? (
          <ContactPicker
            onSaved={added=>{
              setP(null);
              refreshContacts(x=>x+1);
              N(added+" nova(s) autorização(ões). Revise o público antes de enviar.");
            }}
            revision={consentRevision}
            key={s.sender}
            sender={s.sender}
            ids={s.contactIds}
            change={(contactIds) => update({ contactIds })}
          />
        ) : (
            <FilterFields
              data={data}
              value={s.filters}
              onChange={(filters) => update({ filters })}
            />
        )}
        {[s.first, s.follow, ...alternatives.map((v) => v.message)].some((m) => m?.kind === "text" && m.actions) && (
          <label>
            Etapa ao clicar em “Quero conversar”
            <select
              value={s.replyStage || ""}
              onChange={(e) => update({ replyStage: e.target.value })}
            >
              <option value="">Manter etapa atual</option>
              {data.stages
                .filter(
                  (x) =>
                    x.kind === "open" &&
                    (!s.filters.funnel || x.funnel === s.filters.funnel),
                )
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.funnel_name} · {x.name}
                  </option>
                ))}
            </select>
            <small>
              A mudança se aplica às ofertas que pertencem ao funil da etapa
              escolhida.
            </small>
          </label>
        )}
        </EditorSection>
        <EditorSection id="campaign-message" title="Mensagens" icon={MessageCircle}>
        <h3>{alternatives.length ? "Primeira mensagem · Variação A" : "Primeira mensagem"}</h3>
        <MessageFields
          data={data}
          sender={s.sender}
          value={s.first}
          showPreview={false}
          onChange={(first) => update({ first })}
        />
        <section aria-label="Teste A/B" className="campaign-experiment-setup">
          <div className="campaign-heading">
            <div>
              <h3>Teste A/B</h3>
              <p className="text-sm text-text-2">Compare até cinco versões da primeira mensagem. Cada contato recebe uma versão.</p>
            </div>
            <Button variant="outline" disabled={!s.sender || alternatives.length >= 4}
              onClick={() => addAlternative(blank(s.sender))}>
              Adicionar variação
            </Button>
          </div>
          {(alternatives.length > 0 || (canSuggest && s.first.kind === "text")) && <>
            <div className="campaign-fields">
              {canCompareSales && <label>Objetivo do teste
                <select value={goal} onChange={e => update({ goal: e.target.value as ExperimentGoal })}>
                  {Object.entries(experimentGoals).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
              </label>}
              {alternatives.length > 0 && <label>Distribuição do público
                <select value={balanced ? "balanced" : "manual"} onChange={e => update({
                  distribution: e.target.value === "balanced" ? "balanced" : "manual",
                  alternatives: alternatives.map(item => ({ ...item, quantity: Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1 })),
                })}>
                  <option value="balanced">Dividir igualmente</option>
                  <option value="manual">Definir quantidades</option>
                </select>
              </label>}
            </div>
            {alternatives.length > 0 && <small>
              {balanced ? "O sorteio distribui o público elegível em grupos com diferença máxima de uma pessoa." :
                "O sorteio reserva as quantidades abaixo. Os demais contatos ficam na variação A."}
              {" "}Confira os totais antes de confirmar o envio.
            </small>}
          </>}
          {canSuggest && s.first.kind === "text" && s.sender && alternatives.length < 4 &&
            <VariationSuggestion key={JSON.stringify([s.sender, s.first.body, goal])} body={s.first.body} goal={goal}
              next={alternatives.length + 2} onAdd={body => {
                if (s.first.kind === "text") addAlternative({ ...s.first, body });
              }} />}
          {s.first.kind === "meta" && <small>Use modelos de marketing aprovados pela Meta em cada variação.</small>}
          {alternatives.map((group, i) => {
            const label = String.fromCharCode(66 + i);
            return <fieldset key={i} className="space-y-3 border-t border-line pt-3">
              <legend className="sr-only">Variação {label}</legend>
              <div className="campaign-heading">
                <strong>Variação {label}</strong>
                {!balanced && <label>Quantidade de contatos
                  <input aria-label={`Quantidade de contatos da variação ${label}`} type="number" min={1} step={1} value={group.quantity || ""}
                    onChange={(e) => changeAlternative(i, { quantity: Number(e.target.value) })} />
                </label>}
                <Button variant="ghost" aria-label={`Remover variação ${label}`}
                  onClick={() => update({ alternatives: alternatives.filter((_, index) => index !== i) })}>Remover</Button>
              </div>
              <MessageFields data={data} sender={s.sender} value={group.message}
                onChange={(message) => changeAlternative(i, { message })} />
            </fieldset>;
          })}
        </section>
        <label className="campaign-check">
          <input
            type="checkbox"
            disabled={!!s.reactivation}
            checked={!!s.follow}
            onChange={(e) =>
              update({ follow: e.target.checked ? blank(s.sender) : null })
            }
          />
          Enviar um retorno se o cliente não responder
        </label>
        {s.follow && (
          <>
            <label>
              Horas após o primeiro envio
              <input
                type="number"
                min={1}
                max={720}
                value={s.hours}
                onChange={(e) => update({ hours: Number(e.target.value) })}
              />
            </label>
            <MessageFields
              data={data}
              sender={s.sender}
              value={s.follow}
              onChange={(follow) => update({ follow })}
            />
          </>
        )}
        <details>
          <summary>Teste em um único número</summary>
          {alternatives.length > 0 && <label>Variação para testar
            <select value={selectedTestVariant} onChange={(e) => setTestVariant(Number(e.target.value))}>
              {[s.first, ...alternatives.map((v) => v.message)].map((_, i) =>
                <option key={i} value={i + 1}>Variação {String.fromCharCode(65 + i)}</option>)}
            </select>
          </label>}
          <label>
            Seu telefone de teste cadastrado, com DDI
            <MaskedInput mask="international" type="tel"
              value={test}
              onChange={(e) => setTest(e.target.value)}
            />
          </label>
          <Button variant="outline" disabled={!test.trim()} onClick={() => { setTestError(""); setConfirmTest(true); }}>
            <Send size={15} aria-hidden /> Enviar teste
          </Button>
        </details>
        </EditorSection>
        <EditorSection id="campaign-schedule" title="Programação e envio" icon={CalendarClock}>
        <div className="campaign-fields">
          <label>
            Quando enviar
            <select
              value={when}
              onChange={(e) => {
                setWhen(e.target.value);
                update({ startsAt: e.target.value === "later" && date ? new Date(date).toISOString() : undefined });
                setP(null);
              }}
            >
              <option value="now">Após a confirmação</option>
              <option value="later">Agendar para uma data</option>
            </select>
          </label>
          {when === "later" && (
            <label>
              Data e hora de início ({Intl.DateTimeFormat().resolvedOptions().timeZone})
              <input
                type="datetime-local"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  update({ startsAt: e.target.value ? new Date(e.target.value).toISOString() : undefined });
                  setP(null);
                }}
              />
            </label>
          )}
        </div>
        <DeliveryControls value={s.deliveryRules} change={deliveryRules => update({deliveryRules})} />
        <section aria-label="Cadência de envio" className="space-y-2">
          <h3>Cadência de envio</h3>
          <div className="campaign-fields">
            <label>Mensagens por lote<input type="number" min={1} max={10000} step={1} value={s.cadence?.batchSize || ""}
              onChange={e=>update({cadence:{...(s.cadence ?? defaultCadence),batchSize:Number(e.target.value)}})} /></label>
            <label>Pausa entre lotes (minutos)<input type="number" min={1} max={10080} step={1} value={s.cadence?.pauseMinutes || ""}
              onChange={e=>update({cadence:{...(s.cadence ?? defaultCadence),pauseMinutes:Number(e.target.value)}})} /></label>
          </div>
          <p className="text-sm text-text-2">A primeira mensagem e os retornos compartilham a cadência desta campanha.</p>
        </section>
        </EditorSection>
        </div>
        <aside className="campaign-editor-summary campaign-panel" aria-label="Resumo do envio">
          <header><span className="campaign-editor-icon"><MessageCircle aria-hidden /></span><h2>Prévia da primeira mensagem</h2></header>
          <div className="campaign-preview-thread">
            <small>Destinatária de exemplo · Ana Silva</small>
            {!!alternatives.length && <div className="campaign-segments" role="group" aria-label="Prévia da variação">
              {[s.first, ...alternatives.map(group => group.message)].map((_, index) =>
                <button type="button" className="campaign-chip" key={index} aria-pressed={selectedPreview === index}
                  aria-label={"Visualizar variação " + String.fromCharCode(65 + index)}
                  onClick={() => setPreviewVariant(index)}>{String.fromCharCode(65 + index)}</button>)}
            </div>}
            <MessagePreview data={data} value={alternatives[selectedPreview - 1]?.message ?? s.first} />
          </div>
          <header><span className="campaign-editor-icon"><ListChecks aria-hidden /></span><h2>Resumo do envio</h2></header>
          <div className="campaign-summary-rows">{summary.map(({id,icon:Icon,label,value})=>
            <button key={id} type="button" aria-label={"Ir para "+label} onClick={()=>{
              const heading = document.getElementById(id);
              heading?.focus({preventScroll:true});
              heading?.scrollIntoView({block:"start"});
            }}>
              <Icon aria-hidden/><span><small>{label}</small><strong>{value}</strong>
                {id === "campaign-audience" && audienceStage && <StageBadge className="mt-1" name={audienceStage.name} color={audienceStage.color} />}
              </span><ArrowUpRight aria-hidden/>
            </button>
          )}</div>
          <div className="campaign-editor-actions">
          <Button
            variant="outline"
            onClick={() =>
              void run(async () => {
                await save();
                N("Rascunho salvo.");
              })
            }
          >
            <Save size={16}/> Salvar rascunho
          </Button>
          <Button
            onClick={() =>
              void run(async () => {
                if (
                  when === "later" &&
                  !(new Date(date).getTime() > Date.now())
                )
                  throw Error("Escolha uma data futura.");
                if (s.contactIds?.length === 0)
                  throw Error("Selecione pelo menos um contato.");
                await save();
                setP(await request<Preview>("", { op: "preview", spec: s }));
                requestAnimationFrame(() => reviewRef.current?.focus());
              })
            }
          >
            <CheckCheck size={16}/> Revisar público e envio
          </Button>
        </div>
        {notice && <p className="campaign-editor-notice" role="status">{notice}</p>}
        {p && (
          <div ref={reviewRef} tabIndex={-1} className="campaign-review">
            <strong>
              {p.count} de {p.count + Object.values(p.excluded).reduce((sum,n)=>sum+n,0)} receberão a campanha · {account?.name} · {account?.provider}
            </strong>
            <p>
              {when === "now"
                ? "Envio após confirmação"
                : new Date(date).toLocaleString("pt-BR")}
            </p>
            {s.deliveryRules?.window && <p>Janela de Brasília · {s.deliveryRules.window.days.map(day => ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"][day - 1]).join(", ")} · {s.deliveryRules.window.start} às {s.deliveryRules.window.end}</p>}
            {s.deliveryRules?.dailyLimit && <p>Até {s.deliveryRules.dailyLimit} envios por dia.</p>}
            {!!s.deliveryRules?.delaySeconds && <p>Intervalo mínimo entre mensagens de {s.deliveryRules.delaySeconds} segundos.</p>}
            {s.cadence && <p>Lotes para a primeira mensagem: {Math.ceil(p.count / s.cadence.batchSize)}. Até {s.cadence.batchSize} por lote, com pausa de {s.cadence.pauseMinutes} min.</p>}
            {p.groupError && <p role="alert">{p.groupError}</p>}
            {!p.groupError && p.groups?.length > 1 && <ul aria-label="Distribuição das variações" className="flex flex-wrap gap-2">
              {p.groups.map((size, i) => <li key={i} className="rounded-full border border-line px-3 py-1 text-sm">
                Variação {String.fromCharCode(65 + i)} · {size} {size === 1 ? "contato" : "contatos"}
              </li>)}
            </ul>}
            {p.sample.length > 0 && <p>Amostra: {p.sample.join(", ")}</p>}
            <ConsentReview rows={p.pending} onSaved={added => {
              setP(null);
              refreshContacts(x=>x+1);
              void run(async () => {
                setP(await request<Preview>("", {op:"preview",spec:s}));
                N(added+" nova(s) autorização(ões). Confira o público antes de confirmar.");
              });
            }}/>
            {Object.entries(p.excluded).map(([k, v]) => (
              <p key={k}>
                {k}: {v}
              </p>
            ))}
            <Button
              disabled={!p.count || !!p.groupError}
              onClick={() =>
                void run(async () => {
                  await request("", {
                    op: "launch",
                    id, revision,
                    spec: s,
                    token: p.token,
                    date:
                      when === "later" ? new Date(date).toISOString() : null,
                  });
                  refresh();
                  close();
                })
              }
            >
              <Send size={16}/>{when === "later" ? "Confirmar agendamento" : "Confirmar envio"}
            </Button>
          </div>
        )}
      </aside>
      </fieldset>
      {confirmTest && (
        <CrmDialog title="Enviar mensagem de teste?" description={test} icon={Send} busy={busy}
          onClose={() => setConfirmTest(false)}
          footer={<>
            <Button variant="outline" disabled={busy} onClick={() => setConfirmTest(false)}>Cancelar</Button>
            <Button disabled={busy} onClick={() => void sendTest()}>{busy ? "Enviando…" : "Enviar teste"}</Button>
          </>}
        >
          <p className="text-sm text-text-2">A mensagem será enviada ao telefone de teste informado.</p>
          {testError && <p className="mt-3 text-sm text-danger-text" role="alert">{testError}</p>}
        </CrmDialog>
      )}
    </section>
  );
}
