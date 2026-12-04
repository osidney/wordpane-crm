"use client";
import { cadence, defaultCadence } from "@/lib/wa-campaign";
import { useState } from "react";
import { ContactPicker } from "./contact-picker";
import { Button } from "@/components/ui/button";
import {
  emptySegment,
  personalize,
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
    <div className="campaign-fields">
      <label>
        Funil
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
}: {
  data: Overview;
  sender: string;
  value: Content;
  onChange: (v: Content) => void;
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
          value={value.kind === "text" ? "text" : value.model}
          onChange={(e) => {
            const id = e.target.value;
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
            <option value="text">Texto personalizado</option>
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
      {value.kind === "text" && (
        <>
          <label>
            Mensagem
            <textarea
              placeholder="Olá, {{primeiro_nome}}!"
              rows={3}
              maxLength={950}
              value={value.body}
              onChange={(e) => onChange({ ...value, body: e.target.value })}
            />
          </label>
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
          <label key={i}>
            Variável {i + 1}
            <input
              value={v}
              onChange={(e) =>
                onChange({
                  ...value,
                  variables: value.variables.map((x, k) =>
                    k === i ? e.target.value : x,
                  ),
                })
              }
            />
          </label>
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
                <label key={k}>
                  Variável {k + 1} do cartão {i + 1}
                  <input
                    value={v}
                    onChange={(e) =>
                      update({
                        ...fields,
                        variables: fields.variables.map((x, n) =>
                          n === k ? e.target.value : x,
                        ),
                      })
                    }
                  />
                </label>
              ))}
              <p>
                {renderBody(
                  card.body,
                  fields.variables.map((v) => personalize(v, "Ana Silva")),
                )}
              </p>
              <small>{card.buttons.map((b) => b.text).join(" · ")}</small>
            </fieldset>
          );
        })}
      <div className="campaign-bubble">
        <small>Prévia · Ana Silva</small>
        <p>
          {value.kind === "text"
            ? personalize(value.body || "…", "Ana Silva")
            : value.kind === "meta"
              ? renderBody(
                  model?.body || "",
                  value.variables.map((v) => personalize(v, "Ana Silva")),
                )
              : personalize(value.data.text, "Ana Silva")}
        </p>
        {value.kind === "interactive" &&
          (value.data.type === "buttons"
            ? value.data.buttons.map((b) => <b key={b.id}>{b.text}</b>)
            : value.data.cards.map((c, i) => (
                <div className="rounded-lg border p-2" key={i}>
                  <strong>{personalize(c.text, "Ana Silva")}</strong>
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
    </div>
  );
}
export function Editor({
  data,
  row,
  close,
  refresh,
}: {
  data: Overview;
  row: CampaignRow | null;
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
    [p, setP] = useState<Preview | null>(null),
    [when, setWhen] = useState("now"),
    [date, setDate] = useState(""),
    [test, setTest] = useState(""),
    [busy, B] = useState(false),
    [notice, N] = useState("");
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
    if (!cadence.safeParse(s.cadence).success) throw Error("Informe de 1 a 10.000 mensagens por lote e de 1 a 10.080 minutos de pausa.");
    const r = await request<{ id: string; revision: string }>("", { op: "save", id, spec: s, revision });
    setId(r.id);
    setRevision(r.revision);
    refresh();
    return r.id;
  }
  const account = data.connections.find((c) => c.id === s.sender);
  return (
    <section className="campaign-panel">
      <div className="campaign-heading">
        <h2>{row ? "Editar campanha" : "Nova campanha"}</h2>
        <Button variant="ghost" onClick={close}>
          Voltar
        </Button>
      </div>
      <fieldset disabled={busy} className="space-y-5">
        <div className="campaign-fields">
          <label>
            Nome da campanha
            <input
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
        <h3>Público</h3>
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
        {s.contactIds !== undefined ? (
          <ContactPicker
            key={s.sender}
            sender={s.sender}
            ids={s.contactIds}
            change={(contactIds) => update({ contactIds })}
          />
        ) : (
          <>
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
            <FilterFields
              data={data}
              value={s.filters}
              onChange={(filters) => update({ filters })}
            />
          </>
        )}
        {((s.first.kind === "text" && s.first.actions) ||
          (s.follow?.kind === "text" && s.follow.actions)) && (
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
        <h3>Primeira mensagem</h3>
        <MessageFields
          data={data}
          sender={s.sender}
          value={s.first}
          onChange={(first) => update({ first })}
        />
        <label className="campaign-check">
          <input
            type="checkbox"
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
          <label>
            Seu telefone de teste cadastrado, com DDI
            <input
              type="tel"
              value={test}
              onChange={(e) => setTest(e.target.value)}
            />
          </label>
          <Button
            variant="outline"
            onClick={() =>
              void run(async () => {
                if (
                  !window.confirm(
                    "Enviar a primeira mensagem de teste para " + test + "?",
                  )
                )
                  return;
                await request("", {
                  op: "test",
                  spec: s,
                  phone: test.replace(/\D/g, ""),
                });
                N("Teste enviado.");
              })
            }
          >
            Enviar teste
          </Button>
        </details>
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
        <div className="campaign-fields">
          <label>
            Quando enviar
            <select
              value={when}
              onChange={(e) => {
                setWhen(e.target.value);
                setP(null);
              }}
            >
              <option value="now">Após a confirmação</option>
              <option value="later">Agendar para uma data</option>
            </select>
          </label>
          {when === "later" && (
            <label>
              Data e hora local
              <input
                type="datetime-local"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setP(null);
                }}
              />
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              void run(async () => {
                await save();
                N("Rascunho salvo.");
              })
            }
          >
            Salvar rascunho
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
              })
            }
          >
            Revisar público e envio
          </Button>
        </div>
        {p && (
          <div className="campaign-review">
            <strong>
              {p.count} destinatário(s) · {account?.name} · {account?.provider}
            </strong>
            <p>
              {when === "now"
                ? "Envio após confirmação"
                : new Date(date).toLocaleString("pt-BR")}
            </p>
            {s.cadence && <p>Lotes para a primeira mensagem: {Math.ceil(p.count / s.cadence.batchSize)}. Até {s.cadence.batchSize} por lote, com pausa de {s.cadence.pauseMinutes} min.</p>}
            {p.sample.length > 0 && <p>Amostra: {p.sample.join(", ")}</p>}
            {Object.entries(p.excluded).map(([k, v]) => (
              <p key={k}>
                {k}: {v}
              </p>
            ))}
            <Button
              disabled={!p.count}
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
              {when === "later" ? "Confirmar agendamento" : "Confirmar envio"}
            </Button>
          </div>
        )}
      </fieldset>
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
