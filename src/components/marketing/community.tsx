"use client";
import c from "./social-scope.module.css";
import { SocialIcon } from "./social-scope";
import { PageControls } from "../ui/page-controls";
import {
  ChevronsLeft as FirstPage,
  ChevronRight as MorePage,
} from "lucide-react";
import { useState } from "react";
import { MessageCircle, AtSign, Star, RefreshCw } from "lucide-react";
import {
  areas,
  weekdays,
  dayNames,
  signal,
  privateReply,
  type Area,
  type Feed,
  type Network,
  type Pick,
  type Entry,
} from "@/lib/marketing-community";
import { communityAction } from "@/server/marketing/community-actions";
import type { Query } from "@/server/marketing/community-api";
import { createMarketingTask } from "@/server/marketing/actions";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Head } from "./charts";
import s from "./marketing.module.css";

type Review = {
  label: string;
  detail: string;
  op: Query["action"] | { kind: "task"; item: Entry };
};
const read = { kind: "read" } as const;
type CommunityProps = {
  section: Area;
  embedded?: boolean;
  source?: {
    connection: string;
    account: Network;
    feed: Feed;
    post?: string;
    cursor?: string;
    writes: boolean;
    demo: boolean;
    refresh: () => void;
    view: "rules" | "item" | "business";
  };
};
export function Community(props: CommunityProps) {
  return <Panel {...props} key={props.section} />;
}
function Panel({ section, embedded, source }: CommunityProps) {
  const reviews = section === "reviews",
    comments = section === "comments";
  const [keys, setKeys] = useState<Pick[]>(),
    [key, setKey] = useState(source?.connection ?? ""),
    [accounts, setAccounts] = useState<Network[] | undefined>(
      source ? [source.account] : undefined,
    ),
    [id, select] = useState(source?.account.id ?? "");
  const a = accounts?.find((n) => n.id === id);
  const [f, show] = useState<Feed | undefined>(source?.feed),
    [busy, wait] = useState(false),
    [note, say] = useState(""),
    [error, fail] = useState(""),
    [demo, simulate] = useState(!!source?.demo),
    [writes, enable] = useState(!!source?.writes);
  const [post, open] = useState(source?.post ?? ""),
    [cursor, page] = useState(source?.cursor ?? ""),
    [filter, search] = useState(""),
    [state, pick] = useState("");
  const [review, check] = useState<Review>(),
    [editing, edit] = useState(""),
    [message, compose] = useState(""),
    [keyword, word] = useState(""),
    [test, tryWord] = useState("");
  const [day, pickDay] = useState(0),
    [start, setStart] = useState("09:00"),
    [end, setEnd] = useState("18:00");
  const [kind, change] = useState<"site" | "photo" | "description" | "service">(
      "description",
    ),
    [value, update] = useState("");
  const [done, mark] = useState<string[]>([]);
  const items =
    f?.items.filter(
      (i) =>
        (!state || signal(i) === state) &&
        [i.author, i.text]
          .join(" ")
          .toLowerCase()
          .includes(filter.trim().toLowerCase()),
    ) ?? [];
  const possible = demo || writes;
  const urgent = f?.items.filter(
    (i) => !i.reply && signal(i) === "Atenção",
  ).length;
  const privateMode = privateReply(a?.platform ?? "");
  async function load(k = key, n = id, p = post, c = cursor) {
    wait(true);
    fail("");
    say("");
    edit("");
    compose("");
    search("");
    pick("");
    show(undefined);
    if (k !== key || n !== id) {
      word("");
      tryWord("");
      update("");
      mark([]);
    }
    setKey(k);
    select(n);
    open(p);
    page(c);
    if (!k) setKeys(undefined);
    if (!n) setAccounts(undefined);
    try {
      const result = await communityAction({
        section,
        key: k || undefined,
        account: n || undefined,
        post: p || undefined,
        cursor: c || undefined,
        action: read,
      });
      if (result.error) {
        fail(result.error);
        return;
      }
      simulate(!!result.demo);
      enable(!!result.writes);
      if (result.keys) {
        setKeys(result.keys);
        if (result.keys.length === 1)
          return await load(result.keys[0]!.id, "", "", "");
      }
      if (result.accounts) {
        setAccounts(result.accounts);
        if (result.accounts.length === 1)
          return await load(k, result.accounts[0]!.id, "", "");
      }
      show(result.feed);
    } catch {
      fail("Não foi possível atualizar a consulta.");
    } finally {
      wait(false);
    }
  }
  async function confirm() {
    if (!review || !a || busy) return;
    const { op } = review;
    wait(true);
    fail("");
    say("");
    try {
      if (op.kind === "task") {
        const title = (areas[section] + " · " + op.item.author).slice(0, 160);
        const r = await createMarketingTask(
          title,
          (a.label + "\n" + op.item.text + "\n" + (op.item.url || "")).slice(
            0,
            1200,
          ),
        );
        if (!r.ok) {
          fail(r.error || "Confira as tarefas antes de repetir.");
          return;
        }
        mark([...done, op.item.id]);
        say("Tarefa criada no CRM.");
        return;
      }
      const r = await communityAction({
        section,
        key,
        account: id,
        post: post || undefined,
        cursor: cursor || undefined,
        action: op,
        confirmed: true,
      });
      if (r.error) {
        fail(r.error);
        return;
      }
      if (op.kind === "ai" && r.draft) {
        edit(op.id);
        compose(r.draft);
      } else if (op.kind === "monitor") show({ ...f!, monitor: op.active });
      else if (source && !demo) source.refresh();
      else if (!demo) await load();
      say(r.note || "Confira o resultado na rede.");
    } catch {
      fail("Sem confirmação. Consulte o estado antes de repetir.");
    } finally {
      wait(false);
      check(undefined);
    }
  }
  return (
    <div className={s.form}>
      {!source && (
        <section className={s.card}>
          {!embedded && (
            <>
              <Head
                title={areas[section]}
                icon={reviews ? Star : comments ? MessageCircle : AtSign}
              />
              <p>
                {reviews
                  ? "Acompanhe avaliações e o desempenho da unidade no Google."
                  : comments
                    ? "Consulte publicações comentadas e gerencie regras por palavra-chave."
                    : "Revise marcações recebidas nas contas conectadas, conforme a rede disponibilizar."}
              </p>
            </>
          )}
          <div className={s.row}>
            {keys && keys.length > 0 && (
              <label>
                Chave da empresa
                <select
                  className="block w-full"
                  disabled={busy}
                  value={key}
                  onChange={(e) => load(e.target.value, "", "", "")}
                >
                  <option value="">Escolher chave</option>
                  {keys.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {accounts && accounts.length > 0 && (
              <label>
                {reviews ? "Unidade" : "Conta"}
                <select
                  className="block w-full"
                  disabled={busy}
                  value={id}
                  onChange={(e) => load(key, e.target.value, "", "")}
                >
                  <option value="">Escolher conta</option>
                  {accounts.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button disabled={busy} onClick={() => load()} size="sm">
              <RefreshCw size={14} />
              {keys ? "Atualizar" : "Consultar chaves salvas"}
            </Button>
          </div>
          {keys?.length === 0 && (
            <p>
              Configure uma chave da Zernio em Configurações e autorize o
              acesso.
            </p>
          )}
          {accounts?.length === 0 && (
            <p>
              Nenhuma conta autorizada para esta seção. Confira as permissões na
              Zernio.
            </p>
          )}
          {demo && (
            <strong>
              Simulador local · Dados fictícios. Nenhum envio externo.
            </strong>
          )}
          {a && !possible && (
            <p>Modo de leitura. A publicação externa não está habilitada.</p>
          )}
        </section>
      )}
      <div className="sticky top-0 z-10 empty:hidden" aria-live="polite">
        {(busy || note || error) && (
          <div className={s.card}>{busy ? "Aguarde…" : error || note}</div>
        )}
      </div>
      {a && f && (
        <>
          {f.warning && <p role="status">{f.warning}</p>}
          {reviews && source?.view !== "item" && (
            <section className={s.card}>
              <div className={s.between}>
                <h3>{f.business?.name || a.label}</h3>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    check({
                      op: { kind: "monitor", active: !f.monitor },
                      label: f.monitor
                        ? "Remover alertas do Meu Dia"
                        : "Monitorar no Meu Dia",
                      detail:
                        "A consulta considera até 50 avaliações recentes sem resposta que pedem atenção.",
                    })
                  }
                >
                  {f.monitor ? "Remover alertas" : "Monitorar no Meu Dia"}
                </Button>
              </div>
              <div className={s.between}>
                {f.stats?.map((x) => (
                  <div key={x.id}>
                    <small>{x.id}</small>
                    <h3>{x.label}</h3>
                  </div>
                ))}
              </div>
              <small>
                Nota e avaliações gerais. Ações no perfil nos últimos 30 dias,
                sujeitas a atraso do Google.
              </small>
              {f.business && (
                <details>
                  <summary className="cursor-pointer font-semibold">
                    Dados da unidade
                  </summary>
                  <div className={s.stack + " mt-3"}>
                    <p>
                      {f.business.description || "Sem descrição"} ·{" "}
                      {f.business.site}
                    </p>
                    <p>
                      {f.business.hours.join(" · ") ||
                        "Horários não informados"}
                    </p>
                    <p>
                      {f.business.services.join(" · ") ||
                        "Sem serviços informados"}
                    </p>
                    {f.business.reviewUrl && (
                      <a
                        className="text-brand-text"
                        target="_blank"
                        rel="noreferrer"
                        href={f.business.reviewUrl}
                      >
                        Abrir link de avaliação ↗
                      </a>
                    )}
                    {possible && (
                      <>
                        <label>
                          Atualizar no Google
                          <select
                            className="block w-full"
                            value={kind}
                            onChange={(e) => {
                              change(e.target.value as typeof kind);
                              update("");
                            }}
                          >
                            <option value="description">Descrição</option>
                            <option value="service">Adicionar serviço</option>
                            <option value="site">Site</option>
                            <option value="photo">
                              Adicionar foto por URL
                            </option>
                          </select>
                        </label>
                        <textarea
                          aria-label="Novo conteúdo"
                          placeholder={
                            kind === "service"
                              ? "Nome do serviço"
                              : kind === "description"
                                ? "Nova descrição"
                                : "https://"
                          }
                          maxLength={
                            kind === "service"
                              ? 120
                              : kind === "description"
                                ? 750
                                : 2000
                          }
                          value={value}
                          onChange={(e) => update(e.target.value)}
                        />
                        <Button
                          disabled={busy || !value.trim()}
                          variant="outline"
                          onClick={() =>
                            check({
                              op: { kind, message: value },
                              label:
                                kind === "service"
                                  ? "Adicionar serviço"
                                  : kind === "description"
                                    ? "Substituir descrição"
                                    : kind === "site"
                                      ? "Substituir site"
                                      : "Adicionar foto",
                              detail: value,
                            })
                          }
                        >
                          Revisar alteração
                        </Button>
                        <h3>Horário regular</h3>
                        <small>
                          Substitui apenas um dia. Para dias com turnos
                          separados ou funcionamento noturno use o Google.
                        </small>
                        <div className={s.row}>
                          <label>
                            Dia
                            <select
                              className="block"
                              value={day}
                              onChange={(e) => pickDay(Number(e.target.value))}
                            >
                              {dayNames.map((name, i) => (
                                <option key={name} value={i}>
                                  {name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Abertura
                            <input
                              className="block"
                              type="time"
                              value={start}
                              onChange={(e) => setStart(e.target.value)}
                            />
                          </label>
                          <label>
                            Fechamento
                            <input
                              className="block"
                              type="time"
                              value={end}
                              onChange={(e) => setEnd(e.target.value)}
                            />
                          </label>
                        </div>
                        <Button
                          variant="outline"
                          disabled={!start || !end || start >= end || busy}
                          onClick={() =>
                            check({
                              op: {
                                kind: "hours",
                                day: weekdays[day]!,
                                start,
                                end,
                              },
                              label: "Substituir horário regular",
                              detail:
                                dayNames[day] + " · " + start + " – " + end,
                            })
                          }
                        >
                          Revisar horário
                        </Button>
                      </>
                    )}
                  </div>
                </details>
              )}
            </section>
          )}
          {comments && !post && (
            <>
              <section className={s.card}>
                <h3>Regras por palavra-chave</h3>
                <p>
                  {privateMode ? "Mensagem privada" : "Resposta pública"} ·{" "}
                  {a.platform}. Confira regras do CRM e da Zernio para evitar
                  respostas duplicadas.
                </p>
                {f.rules?.map((r) => (
                  <div className={s.between} key={r.id}>
                    <div>
                      <strong>{r.name}</strong>
                      <small className="block">
                        {r.active ? "Ativa" : "Pausada"} ·{" "}
                        {r.keywords.join(", ") || "Qualquer comentário"}
                      </small>
                      <p>{r.reply}</p>
                    </div>
                    {possible && r.name.startsWith("WordPane · ") && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          check({
                            label: r.active
                              ? "Pausar regra"
                              : "Ativar respostas automáticas",
                            detail:
                              (!r.active && a.platform === "instagram"
                                ? "Confira as automações do Instagram no CRM. Regras sobrepostas podem enviar duas respostas ao mesmo comentário. "
                                : "") +
                              r.name +
                              " · " +
                              r.reply +
                              " · " +
                              (privateMode
                                ? "Mensagem privada"
                                : "Resposta pública"),
                            op: { kind: "toggle", id: r.id, active: !r.active },
                          })
                        }
                      >
                        {r.active ? "Pausar" : "Ativar"}
                      </Button>
                    )}
                  </div>
                ))}
                {f.rules?.length === 0 && (
                  <p>Sem regras de comentário nesta conta.</p>
                )}
                {f.rules && (
                  <details>
                    <summary className="cursor-pointer font-semibold">
                      Nova regra · frase exata
                    </summary>
                    <div className={s.stack + " mt-3"}>
                      <small>
                        A regra abrange todas as publicações da conta e começa
                        pausada.
                      </small>
                      <input
                        aria-label="Frase exata"
                        placeholder="Frase exata"
                        maxLength={64}
                        value={keyword}
                        onChange={(e) => word(e.target.value)}
                      />
                      <textarea
                        aria-label="Mensagem automática"
                        placeholder={
                          privateMode ? "Mensagem privada" : "Resposta pública"
                        }
                        maxLength={500}
                        value={message}
                        onChange={(e) => compose(e.target.value)}
                      />
                      <input
                        aria-label="Testar comentário"
                        placeholder="Testar comentário sem enviar"
                        value={test}
                        onChange={(e) => tryWord(e.target.value)}
                      />
                      {test.trim() && (
                        <p role="status">
                          {keyword.trim().toLowerCase() ===
                          test.trim().toLowerCase()
                            ? "Corresponde · " + message
                            : "Não corresponde"}
                        </p>
                      )}
                      {possible && (
                        <Button
                          disabled={busy || !message.trim() || !keyword.trim()}
                          onClick={() =>
                            check({
                              label: "Criar regra pausada",
                              detail: keyword + " → " + message,
                              op: { kind: "rule", message, keyword },
                            })
                          }
                        >
                          Revisar regra
                        </Button>
                      )}
                    </div>
                  </details>
                )}
              </section>
              {!source && (
                <section className={s.card}>
                  <h3>Publicações comentadas</h3>
                  {f.posts?.map((p) => (
                    <Button
                      key={p.id}
                      className="!h-auto !justify-start text-left"
                      disabled={busy}
                      variant="outline"
                      onClick={() => load(key, id, p.id, "")}
                    >
                      {p.label}
                    </Button>
                  ))}
                  {!f.posts?.length && (
                    <p>Nenhuma publicação comentada encontrada.</p>
                  )}
                </section>
              )}
            </>
          )}
          {source?.view !== "business" && (!comments || post) && (
            <>
              {!source && (
                <>
                  <div className={s.between}>
                    {post && (
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => load(key, id, "", "")}
                      >
                        Voltar às publicações
                      </Button>
                    )}
                    <input
                      type="search"
                      aria-label="Buscar nesta página"
                      placeholder="Buscar nesta página"
                      value={filter}
                      onChange={(e) => search(e.target.value)}
                    />
                    <select
                      aria-label="Filtrar sinais"
                      value={state}
                      onChange={(e) => pick(e.target.value)}
                    >
                      <option value="">Todos os sinais</option>
                      {["Atenção", "Oportunidade", "Positiva", "Revisar"].map(
                        (x) => (
                          <option key={x}>{x}</option>
                        ),
                      )}
                    </select>
                  </div>
                  <small>
                    Sinais estimados por nota e palavras-chave nesta página.
                    Confira o contexto antes de responder.
                  </small>
                  {!!urgent && (
                    <p className={s.note} role="status">
                      Atenção pendente · {urgent} sem resposta registrada
                    </p>
                  )}
                  {!items.length && (
                    <p className={s.card}>
                      Nenhum registro encontrado nesta página.
                    </p>
                  )}
                </>
              )}
              {items.map((i) => (
                <article className={source ? c.interaction : s.card} key={i.id}>
                  {source && (
                    <div className={c.row}>
                      {i.picture?.startsWith("https://") ? (
                        <img
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          src={i.picture}
                          alt=""
                          className="size-10 rounded-full object-cover"
                          onError={(e) => (e.currentTarget.hidden = true)}
                        />
                      ) : (
                        <span className="grid size-10 place-items-center rounded-full bg-brand-tint font-semibold text-brand-text">
                          {i.author.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <strong>{i.author}</strong>
                        {i.at && (
                          <small className="block">
                            {new Date(i.at).toLocaleString("pt-BR", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </small>
                        )}
                      </div>
                      <span
                        className={c.dot}
                        data-state={
                          i.reply ? "done" : i.blocked ? "blocked" : "open"
                        }
                      >
                        {i.reply
                          ? "Respondido"
                          : i.blocked
                            ? "Somente leitura"
                            : "Pendente"}
                      </span>
                      {!!i.rating && (
                        <span className="text-amber-500">
                          {"★".repeat(Math.min(5, Math.max(0, i.rating)))}
                        </span>
                      )}
                    </div>
                  )}
                  <div className={s.between}>
                    <strong>
                      {source ? (
                        <span className={c.row}>
                          <SocialIcon network={a.platform} />
                          {a.label}
                        </span>
                      ) : (
                        i.author
                      )}{" "}
                      {i.rating && i.rating > 0 ? " · " + i.rating + "/5" : ""}
                    </strong>
                    <span
                      className={
                        s.badge +
                        (signal(i) === "Atenção" ? " " + s.warning : "")
                      }
                    >
                      {signal(i)}
                    </span>
                  </div>
                  {!source && i.at && (
                    <small>{new Date(i.at).toLocaleString("pt-BR")}</small>
                  )}
                  <p className="whitespace-pre-wrap">
                    {i.text || "Sem texto disponível"}
                  </p>
                  {i.reply && (
                    <div className={s.note}>Resposta publicada · {i.reply}</div>
                  )}
                  <div className={s.row}>
                    {i.url && (
                      <a
                        className="text-brand-text"
                        href={i.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Ver na rede ↗
                      </a>
                    )}
                    {!i.reply && i.text && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          check({
                            op: { kind: "ai", id: i.id },
                            label: "Analisar e sugerir resposta",
                            detail:
                              "A IA receberá a nota e o texto com mascaramento parcial. Confira se tem autorização. Pode haver custo. " +
                              i.text,
                          })
                        }
                      >
                        Analisar com IA
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || done.includes(i.id)}
                      onClick={() =>
                        check({
                          op: { kind: "task", item: i },
                          label: "Criar tarefa no CRM",
                          detail: i.author + " · " + i.text,
                        })
                      }
                    >
                      {done.includes(i.id) ? "Tarefa criada" : "Criar tarefa"}
                    </Button>
                    {!i.blocked && !i.reply && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          edit(i.id);
                          compose("");
                        }}
                      >
                        Responder
                      </Button>
                    )}
                  </div>
                  {editing === i.id && (
                    <>
                      <textarea
                        aria-label="Resposta pública"
                        value={message}
                        maxLength={1000}
                        rows={4}
                        onChange={(e) => compose(e.target.value)}
                      />
                      <div className={s.row}>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => edit("")}
                        >
                          Fechar
                        </Button>
                        {possible && !i.blocked && (
                          <Button
                            size="sm"
                            disabled={busy || !message.trim()}
                            onClick={() =>
                              check({
                                op: { kind: "reply", id: i.id, message },
                                label: "Publicar resposta",
                                detail: i.author + " · " + message,
                              })
                            }
                          >
                            Revisar resposta
                          </Button>
                        )}
                      </div>
                    </>
                  )}
                </article>
              ))}
            </>
          )}
          {!source && (
            <div className={s.row}>
              <PageControls
                previous={
                  cursor && (
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() => load(key, id, post, "")}
                    >
                      <FirstPage aria-hidden />
                      <span>Primeira página</span>
                    </Button>
                  )
                }
                next={
                  f.next && (
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() => load(key, id, post, f.next)}
                    >
                      <span>Próxima</span>
                      <MorePage aria-hidden />
                    </Button>
                  )
                }
              />
            </div>
          )}
        </>
      )}
      {review && (
        <CrmDialog
          compact
          title={review.label}
          busy={busy}
          onClose={() => check(undefined)}
          icon={MessageCircle}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => check(undefined)}
              >
                Cancelar
              </Button>
              <Button disabled={busy} onClick={confirm}>
                {demo &&
                review.op.kind !== "task" &&
                review.op.kind !== "monitor"
                  ? "Simular"
                  : "Confirmar"}
              </Button>
            </>
          }
        >
          <div className={s.form}>
            <strong>{a?.label}</strong>
            <p className="whitespace-pre-wrap break-words">{review.detail}</p>
          </div>
        </CrmDialog>
      )}
    </div>
  );
}
