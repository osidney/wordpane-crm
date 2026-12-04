"use client";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { TeamDirectory } from "@/lib/work-queue";
import {
  api,
  companyStatuses,
  Field,
  localDate,
  Notice,
  safeUrl,
  useData,
  when,
  type Company,
  type Permission,
  type Pipeline,
} from "./common";
import s from "./prospecting.module.css";
import { CompanyCampaigns } from "./company-campaigns";

function PublicLink({ url, label }: { url: string; label: string }) {
  const href = safeUrl(url);
  return href ? (
    <a className={s.link} href={href} target="_blank" rel="noopener noreferrer">
      {label || href}
    </a>
  ) : (
    <span>{label}</span>
  );
}
export function CompanyDetail({
  company,
  team,
  onClose,
  onRefresh,
  onQueue,
  onCampaign,
  billing,
  agenda,
  version,
}: {
  company: Company;
  team: TeamDirectory;
  onClose: () => void;
  onRefresh: () => void;
  onQueue: () => void;
  onCampaign?: () => void;
  billing: boolean;
  agenda: boolean;
  version: number;
}) {
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [funnel, setFunnel] = useState(""),
    [chosenContact, setChosenContact] = useState(company.contactId || "");
  const [people, setPeople] = useState(company.people || []),
    [profiles, setProfiles] = useState(company.profiles || []);
  const pipeline = useData<Pipeline>("/api/pipeline/stages?include=funnels");
  const matches = company.crm?.matches || [];
  const linked =
    matches.find((m) => m.id === chosenContact) ||
    (matches.length === 1 ? matches[0] : undefined);
  const existing = linked?.leadId ? linked : undefined;
  const savedContact = company.contactId
    ? matches.find((m) => m.id === company.contactId)
    : undefined;
  const conversationId = savedContact?.conversationId;
  const leadId = company.leadId || savedContact?.leadId;
  const funnelId =
    existing?.funnelId || funnel || pipeline.data?.funnels[0]?.id || "";
  const url = "/api/prospecting/companies/" + encodeURIComponent(company.id);
  async function run(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(msg);
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const values = [
    ["name", "Empresa"],
    ["unit", "Unidade"],
    ["category", "Segmento"],
    ["cnpj", "CNPJ"],
    ["size", "Porte"],
    ["address", "Endereço"],
    ["city", "Cidade"],
    ["state", "Estado"],
    ["website", "Site"],
    ["phone", "Telefone"],
    ["email", "E-mail"],
  ] as const;
  return (
    <section className={s.panel} aria-label="Ficha da empresa">
      <div className={s.toolbar}>
        <div>
          <p className={s.meta}>Ficha da empresa</p>
          <h2>{company.name}</h2>
        </div>
        <Button variant="outline" size="sm" onClick={onClose}>
          Voltar à lista
        </Button>
      </div>
      <div className={s.actions}>
        <Button size="sm" onClick={onQueue}>
          Mensagem individual
        </Button>
        {onCampaign && (
          <Button size="sm" variant="outline" onClick={onCampaign}>
            Adicionar à campanha
          </Button>
        )}
        {conversationId && (
          <Link
            className={buttonVariants({ size: "sm", variant: "outline" })}
            href={"/inbox?conversation=" + encodeURIComponent(conversationId)}
          >
            Abrir conversa
          </Link>
        )}
        {agenda && conversationId && (
          <Link
            className={buttonVariants({ size: "sm", variant: "outline" })}
            href={
              "/inbox?conversation=" +
              encodeURIComponent(conversationId) +
              "&acao=agendar"
            }
          >
            Agendar
          </Link>
        )}
        {billing && leadId && (
          <Link
            className={buttonVariants({ size: "sm", variant: "outline" })}
            href={"/pipeline/" + encodeURIComponent(leadId) + "/cobrancas"}
          >
            Ver cobranças
          </Link>
        )}
      </div>
      {onCampaign && (
        <CompanyCampaigns companyId={company.id} version={version} />
      )}
      <Notice message={error} error />
      <Notice message={notice} />
      <form
        className={s.stack}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const due = String(f.get("nextDue") || "");
          const fields = Object.fromEntries(
            values.map(([key]) => [
              key,
              String(f.get(key) || "").trim() || null,
            ]),
          );
          void run(
            "save",
            () =>
              api(
                url,
                {
                  ...fields,
                  people: people.map((p) =>
                    Object.fromEntries(
                      Object.entries(p).filter(
                        ([, v]) => typeof v === "string" && v.trim(),
                      ),
                    ),
                  ),
                  profiles,
                  notes: String(f.get("notes") || ""),
                  status: f.get("status"),
                  ownerId: f.get("ownerId") || null,
                  nextAction: f.get("nextAction") || null,
                  nextDue: due ? new Date(due).toISOString() : null,
                },
                "PATCH",
              ),
            "Ficha atualizada.",
          );
        }}
      >
        <div className={s.grid}>
          {values.map(([key, label]) => (
            <Field key={key} label={label}>
              <input
                name={key}
                type={
                  key === "email" ? "email" : key === "website" ? "url" : "text"
                }
                defaultValue={company[key] || ""}
                required={key === "name"}
              />
            </Field>
          ))}
        </div>
        <details>
          <summary className="cursor-pointer font-semibold">
            Pessoas e perfis públicos
          </summary>
          <div className={s.stack}>
            {people.map((p, i) => (
              <div key={i} className={s.record}>
                <div className={s.grid}>
                  {(
                    [
                      ["name", "Nome"],
                      ["role", "Cargo"],
                      ["email", "E-mail"],
                      ["phone", "Telefone"],
                      ["url", "URL do perfil"],
                    ] as const
                  ).map(([k, l]) => (
                    <Field key={k} label={l}>
                      <input
                        value={p[k] || ""}
                        required={k === "name"}
                        onChange={(e) =>
                          setPeople((rows) =>
                            rows.map((x, j) =>
                              j === i ? { ...x, [k]: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </Field>
                  ))}
                </div>
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setPeople((rows) => rows.filter((_, j) => j !== i))
                    }
                  >
                    Remover pessoa
                  </Button>
                </div>
              </div>
            ))}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setPeople((rows) => [...rows, { name: "", role: "" }])
                }
              >
                Adicionar pessoa
              </Button>
            </div>
            {profiles.map((p, i) => (
              <div className={s.grid} key={i}>
                <Field label="Rede">
                  <input
                    required
                    value={p.platform}
                    onChange={(e) =>
                      setProfiles((rows) =>
                        rows.map((x, j) =>
                          j === i ? { ...x, platform: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="URL do perfil">
                  <input
                    required
                    type="url"
                    value={p.url}
                    onChange={(e) =>
                      setProfiles((rows) =>
                        rows.map((x, j) =>
                          j === i ? { ...x, url: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
                <div className="self-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setProfiles((rows) => rows.filter((_, j) => j !== i))
                    }
                  >
                    Remover perfil
                  </Button>
                </div>
              </div>
            ))}
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setProfiles((rows) => [...rows, { platform: "", url: "" }])
                }
              >
                Adicionar perfil
              </Button>
            </div>
          </div>
        </details>
        <div className={s.grid}>
          <Field label="Qualificação">
            <select defaultValue={company.status} name="status">
              {Object.entries(companyStatuses).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Responsável">
            <select name="ownerId" defaultValue={company.ownerId || ""}>
              <option value="">Sem responsável</option>
              {team.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className={s.grid}>
          <Field label="Próxima ação">
            <input name="nextAction" defaultValue={company.nextAction || ""} />
          </Field>
          <Field label="Prazo">
            <input
              type="datetime-local"
              name="nextDue"
              defaultValue={localDate(company.nextDue)}
            />
          </Field>
        </div>
        <Field label="Anotações">
          <textarea name="notes" defaultValue={company.notes || ""} />
        </Field>
        <div>
          <Button disabled={!!busy}>
            {busy === "save" ? "Salvando…" : "Salvar ficha"}
          </Button>
        </div>
      </form>
      <section className={s.record}>
        <h3>Fontes da pesquisa</h3>
        {!!company.discoveries?.length && (
          <details>
            <summary className="cursor-pointer text-sm text-brand-ink">
              Histórico de descoberta
            </summary>
            {company.discoveries.map((d) => (
              <div className={s.record} key={d.searchId}>
                <strong>{d.service}</strong>
                <p className={s.meta}>{when(d.foundAt)}</p>
                {d.observations?.map((o, i) => (
                  <p className="text-sm" key={i}>
                    <PublicLink
                      url={o.evidence?.[0]?.url || o.website || o.source}
                      label={o.evidence?.[0]?.label || o.website || o.source}
                    />
                    {o.phone ? " · " + o.phone : ""}
                    {o.email ? " · " + o.email : ""}
                  </p>
                ))}
              </div>
            ))}
          </details>
        )}
        {(company.evidence || []).length ? (
          company.evidence.map((e, i) => (
            <PublicLink key={i} url={e.url} label={e.label} />
          ))
        ) : (
          <p className={s.meta}>Nenhuma fonte registrada.</p>
        )}
      </section>
      <section className={s.record}>
        <h3>Vínculos no CRM</h3>
        {!!company.units?.length && (
          <div>
            <h4 className="text-sm font-semibold">Outras unidades</h4>
            {company.units.map((u) => (
              <div key={u.id}>
                <Link
                  className={s.link}
                  href={"/prospeccao?empresa=" + encodeURIComponent(u.id)}
                >
                  {[u.name, u.unit, u.address, u.city, u.state]
                    .filter(Boolean)
                    .join(" · ")}
                </Link>
              </div>
            ))}
          </div>
        )}
        {company.crm?.clientFenceId && (
          <p className={s.meta}>
            Área de clientes · {company.crm.clientFenceId}
          </p>
        )}
        {company.crm?.lastInteraction && (
          <p className={s.meta}>
            Última interação em {when(company.crm.lastInteraction)}
          </p>
        )}
        {!company.leadId && matches.length > 0 && (
          <form
            className={s.actions}
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                "link",
                () => api(url, { contactId: chosenContact || null }, "PATCH"),
                "Vínculo atualizado.",
              );
            }}
          >
            <Field label="Contato vinculado">
              <select
                value={chosenContact}
                onChange={(e) => setChosenContact(e.target.value)}
              >
                <option value="">Sem vínculo</option>
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {m.phone || m.channel}
                  </option>
                ))}
              </select>
            </Field>
            <Button
              size="sm"
              variant="outline"
              disabled={!!busy || chosenContact === (company.contactId || "")}
            >
              Salvar vínculo
            </Button>
          </form>
        )}
        {matches.length ? (
          matches.map((m) => (
            <p key={m.id} className="text-sm">
              {m.name} · {m.channel}
              {m.phone ? " · " + m.phone : ""}
            </p>
          ))
        ) : (
          <p className={s.meta}>Nenhum contato correspondente localizado.</p>
        )}
      </section>
      <section className={s.record}>
        <h3>Permissões de contato</h3>
        {company.whatsappPermission && (
          <p className={s.meta}>
            Marketing no WhatsApp:{" "}
            {company.whatsappPermission.allowed ? "autorizado" : "revogado"} ·{" "}
            {company.whatsappPermission.source} ·{" "}
            {when(company.whatsappPermission.date)}
          </p>
        )}
        {(company.permissions || []).map((p, i) => (
          <div className={s.row} key={i}>
            <p className="text-sm">
              {p.channel} · {p.destination} ·{" "}
              {p.allowed ? "Permitido" : "Revogado"}
              <small className="block">
                {p.source} · {when(p.date)}
              </small>
            </p>
            {p.allowed && (
              <Button
                size="sm"
                variant="outline"
                disabled={!!busy}
                onClick={() =>
                  void run(
                    "permission",
                    () =>
                      api(
                        url,
                        {
                          permissions: company.permissions.map((x, j) =>
                            j === i
                              ? {
                                  ...x,
                                  allowed: false,
                                  date: new Date().toISOString(),
                                }
                              : x,
                          ),
                        },
                        "PATCH",
                      ),
                    "Permissão revogada.",
                  )
                }
              >
                Revogar
              </Button>
            )}
          </div>
        ))}
        <details>
          <summary className="cursor-pointer text-sm text-brand-ink">
            Registrar permissão explícita
          </summary>
          <form
            className={s.stack}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const permission: Permission = {
                channel: String(f.get("channel")) as Permission["channel"],
                destination: String(f.get("destination")).trim(),
                source: String(f.get("source")).trim(),
                date: new Date().toISOString(),
                allowed: true,
              };
              void run(
                "permission",
                () =>
                  api(
                    url,
                    {
                      permissions: [
                        ...(company.permissions || []).filter(
                          (p) =>
                            p.channel !== permission.channel ||
                            p.destination !== permission.destination,
                        ),
                        permission,
                      ],
                    },
                    "PATCH",
                  ),
                "Permissão registrada.",
              );
            }}
          >
            <div className={s.grid}>
              <Field label="Canal">
                <select name="channel">
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">E-mail</option>
                  <option value="instagram">Instagram</option>
                </select>
              </Field>
              <Field label="Destino autorizado">
                <input
                  required
                  name="destination"
                  placeholder="Telefone, e-mail ou perfil"
                />
              </Field>
            </div>
            <Field label="Origem da autorização">
              <input
                required
                name="source"
                placeholder="Onde o cliente autorizou o contato"
              />
            </Field>
            <label className="text-sm">
              <input required type="checkbox" /> O cliente autorizou o contato
              neste canal e destino.
            </label>
            <div>
              <Button size="sm" disabled={!!busy}>
                Registrar permissão
              </Button>
            </div>
          </form>
        </details>
      </section>
      <form
        className={s.record}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(
            "generate",
            async () => {
              await api("/api/prospecting/outreach", {
                action: "generate",
                companyId: company.id,
                service: f.get("service"),
              });
              onQueue();
            },
            "Solicitação enviada para qualificação.",
          );
        }}
      >
        <h3>Qualificação e abordagem com IA</h3>
        <Field label="Serviço para a abordagem">
          <input
            name="service"
            defaultValue={company.services[0] || ""}
            required
          />
        </Field>
        <div>
          <Button size="sm" variant="outline" disabled={!!busy}>
            Qualificar e gerar rascunho
          </Button>
        </div>
      </form>
      {company.leadId ? (
        <div>
          <Link
            className={buttonVariants({ size: "sm" })}
            href={"/pipeline?oferta=" + encodeURIComponent(company.leadId)}
          >
            Abrir negociação
          </Link>
        </div>
      ) : (
        <form
          className={s.record}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const due = String(f.get("due") || "");
            void run(
              "convert",
              () =>
                api(url + "/convert", {
                  stageId: f.get("stage"),
                  funnelId,
                  contactId: chosenContact || undefined,
                  ownerId: f.get("owner") || undefined,
                  nextAction: f.get("action") || undefined,
                  nextDue: due ? new Date(due).toISOString() : undefined,
                }),
              "Empresa convertida em negociação.",
            );
          }}
        >
          <h3>Converter em negociação</h3>
          {existing?.leadId && (
            <p className={s.meta}>
              O contato já possui uma negociação. A conversão usará a etapa
              atual.
            </p>
          )}
          <Notice message={pipeline.error} error />
          <div className={s.grid}>
            <Field label="Funil">
              <select
                required
                disabled={!!existing?.funnelId}
                value={funnelId}
                onChange={(e) => setFunnel(e.target.value)}
              >
                {pipeline.data?.funnels.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Etapa de entrada">
              <select
                required
                key={funnelId + (existing?.stageId || "")}
                name="stage"
                defaultValue={existing?.stageId || undefined}
              >
                {pipeline.data?.stages
                  .filter(
                    (x) =>
                      x.funnelId === funnelId &&
                      x.kind === "open" &&
                      (!existing?.stageId || x.id === existing.stageId),
                  )
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          {matches.length > 0 && (
            <Field label="Contato correspondente">
              <select
                value={chosenContact}
                required={matches.length > 1}
                onChange={(e) => setChosenContact(e.target.value)}
              >
                <option value="">Selecione o contato</option>
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {m.phone || m.channel}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className={s.grid}>
            <Field label="Responsável pela negociação">
              <select
                name="owner"
                defaultValue={company.ownerId || team.current}
              >
                <option value="">Sem responsável</option>
                {team.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Próxima ação da negociação">
              <input name="action" defaultValue={company.nextAction || ""} />
            </Field>
            <Field label="Prazo da ação">
              <input
                name="due"
                type="datetime-local"
                defaultValue={localDate(company.nextDue)}
              />
            </Field>
          </div>
          <div>
            <Button disabled={!!busy || !funnelId}>
              Converter em negociação
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
