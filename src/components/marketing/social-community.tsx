"use client";
import { useState, useEffect } from "react";
import {
  MessageCircle,
  Clock3,
  CheckCircle2,
  Users,
  Layers,
  Workflow,
  RefreshCw,
  ImageIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Community } from "./community";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { communityAction } from "@/server/marketing/community-actions";
import { signal, type Area, type Feed } from "@/lib/marketing-community";
import type { Destination } from "@/server/marketing/social-api";
import c from "./social-scope.module.css";
import s from "./marketing.module.css";
type Result = Awaited<ReturnType<typeof communityAction>>;
type Source = {
  a: Destination;
  post?: string;
  cursor?: string;
  result: Result;
};
const cache = new Map<string, { at: number; result: Result }>();
export function SocialCommunity({
  section,
  profiles,
  connection,
  scope,
  demo,
}: {
  section: Area;
  profiles: Destination[];
  connection: string;
  scope: string;
  demo: boolean;
}) {
  const [data, set] = useState<Source[]>([]),
    [busy, wait] = useState(true),
    [revision, reload] = useState(0),
    [search, find] = useState(""),
    [state, filter] = useState(""),
    [status, tab] = useState(""),
    [rules, show] = useState(""),
    [post, pick] = useState(""),
    [limit, more] = useState(12);
  const signature = JSON.stringify(profiles);
  function refresh() {
    cache.clear();
    reload((n) => n + 1);
  }
  useEffect(() => {
    let alive = true;
    const list: Destination[] = JSON.parse(signature);
    set([]);
    wait(true);
    async function start() {
      for (const a of list) {
        if (!alive) return;
        const key = JSON.stringify([scope, connection, a.id, section]),
          cached = cache.get(key);
        let result: Result;
        try {
          result =
            cached && Date.now() - cached.at < 45000
              ? cached.result
              : await communityAction({
                  section,
                  key: connection,
                  account: a.id,
                  action: { kind: "read" },
                  preview: true,
                });
          if (!alive) return;
          if (result.feed && cached?.result !== result) {
            if (cache.size >= 60) cache.delete(cache.keys().next().value!);
            cache.set(key, { at: Date.now(), result });
          }
        } catch {
          result = { error: "Falha ao carregar a conta." };
        }
        if (alive) set((old) => [...old, { a, result }]);
      }
      if (alive) wait(false);
    }
    void start();
    return () => {
      alive = false;
    };
  }, [signature, connection, scope, section, revision]);
  const [notice, say] = useState("");
  async function load(a: Destination, p?: string, cursor?: string) {
    if (busy) return;
    wait(true);
    say("");
    try {
      const result = await communityAction({
        section,
        key: connection,
        account: a.id,
        action: { kind: "read" },
        preview: !p,
        post: p,
        cursor,
      });
      if (result.feed)
        set((old) => [
          ...old.filter(
            (x) => !(x.a.id === a.id && x.post === p && x.cursor === cursor),
          ),
          { a, post: p, result, cursor },
        ]);
      else say(result.error || "Dados indisponíveis.");
    } catch {
      say("Não foi possível carregar a página.");
    } finally {
      wait(false);
    }
  }
  const base = data.filter((x) => !x.post && !x.cursor);
  const sources: Source[] =
    section === "comments"
      ? data.flatMap((x) =>
          x.post
            ? [x]
            : (x.result.previews ?? []).flatMap((p) =>
                p.feed &&
                !data.some(
                  (t) => t.a.id === x.a.id && t.post === p.post && !t.cursor,
                )
                  ? [
                      {
                        a: x.a,
                        post: p.post,
                        result: { ...x.result, feed: p.feed },
                      },
                    ]
                  : [],
              ),
        )
      : data;
  const keyOf = (a: Destination, p?: string) => JSON.stringify([a.id, p]);
  const posts = data.flatMap(({ a, result }) =>
    (result.feed?.posts ?? []).map((p) => ({ a, p, key: keyOf(a, p.id) })),
  );
  const seen = new Set<string>();
  const rows = sources
    .flatMap((x) =>
      (x.result.feed?.items ?? [])
        .filter((i) => !i.own)
        .map((i) => ({ x, i, key: JSON.stringify([x.a.id, x.post, i.id]) })),
    )
    .filter(({ key }) => {
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (Date.parse(b.i.at) || 0) - (Date.parse(a.i.at) || 0));
  const pending = rows.filter(({ i }) => !i.reply && !i.blocked).length;
  const visible = rows.filter(
    ({ x, i }) =>
      (!post || post === keyOf(x.a, x.post)) &&
      (!state || signal(i) === state) &&
      (!status ||
        (status === "Pendente" ? !i.reply && !i.blocked : !!i.reply)) &&
      [i.author, i.text, x.a.name]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  const panel = (
    x: Source,
    view: "item" | "business" | "rules",
    feed: Feed,
  ) => (
    <Community
      embedded
      section={section}
      source={{
        view,
        connection,
        post: x.post,
        cursor: x.cursor,
        account: { ...x.a, label: x.a.name, profile: x.a.profile ?? "" },
        demo,
        writes: !!x.result.writes,
        feed,
        refresh: () => {
          show("");
          pick("");
          refresh();
        },
      }}
    />
  );
  const rule = base.find((x) => x.a.id === rules),
    google = base[0],
    reviews = section === "reviews",
    comments = section === "comments";
  const next = [
    ...data,
    ...(comments ? sources.filter((x) => !data.includes(x)) : []),
  ].filter(
    (x) =>
      x.result.feed?.next &&
      !data.some(
        (y) =>
          y.a.id === x.a.id &&
          y.post === x.post &&
          y.cursor === x.result.feed?.next,
      ),
  );
  if (!profiles.length)
    return (
      <div className={s.note}>
        Nenhum perfil compatível disponível. Confira Contas conectadas.
      </div>
    );
  return (
    <div className={s.stack}>
      <div className={s.between}>
        <small role="status">
          {busy
            ? "Carregando perfis…"
            : demo
              ? "Simulador local · Nenhum envio externo."
              : base.some((x) => x.result.writes)
                ? ""
                : "Somente leitura · Respostas externas desativadas."}{" "}
          {comments
            ? "Comentários recentes de até três publicações por página de cada perfil."
            : ""}
        </small>
        <div className={c.row}>
          {comments && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !base.some((x) => x.result.feed)}
              onClick={() => show(base.find((x) => x.result.feed)!.a.id)}
            >
              <Workflow size={16} />
              Regras por palavra-chave
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              pick("");
              refresh();
            }}
          >
            <RefreshCw size={15} />
            Atualizar
          </Button>
        </div>
      </div>
      {notice && <p role="alert">{notice}</p>}
      {data.map((x) =>
        x.result.error ||
        x.result.feed?.warning ||
        x.result.previews?.some((p) => !p.feed) ? (
          <p className={s.note} key={keyOf(x.a, x.cursor)}>
            {x.a.name} ·{" "}
            {x.result.error ||
              x.result.feed?.warning ||
              "Alguns comentários não carregaram. Selecione a publicação para consultar."}
          </p>
        ) : null,
      )}
      {!reviews && (
        <div className={c.metrics}>
          {[MessageCircle, Clock3, CheckCircle2, Users].map((Icon, n) => (
            <div key={n} className={c.tile}>
              <div className={c.row}>
                <Icon />
                {
                  [
                    comments ? "Comentários" : "Menções",
                    "Aguardando resposta",
                    "Respondidos",
                    "Perfis com atividade",
                  ][n]
                }
              </div>
              <b>
                {
                  [
                    rows.length,
                    pending,
                    rows.filter(({ i }) => i.reply).length,
                    new Set(rows.map(({ x }) => x.a.id)).size,
                  ][n]
                }
              </b>
            </div>
          ))}
        </div>
      )}
      <div className={c.layout}>
        <div className={c.stream}>
          <div className={s.between}>
            <div className={c.row}>
              {["", "Pendente", "Respondido"].map((t) => (
                <Button
                  size="sm"
                  key={t}
                  variant={t === status ? "default" : "outline"}
                  onClick={() => tab(t)}
                >
                  {t ? t + "s" : "Todos"}
                </Button>
              ))}
            </div>
            <input
              aria-label="Buscar texto ou perfil"
              placeholder="Buscar texto ou perfil"
              type="search"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
            <select
              aria-label="Filtrar sinais"
              value={state}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">Todos os sinais</option>
              {["Oportunidade", "Atenção", "Positiva", "Revisar"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          {visible.slice(0, limit).map(({ x, i, key }) => (
            <article key={key}>
              {comments && (
                <small className="line-clamp-1">
                  {posts.find((p) => p.key === keyOf(x.a, x.post))?.p.label}
                </small>
              )}
              {panel(x, "item", { items: [i] })}
            </article>
          ))}
          {!busy && !visible.length && (
            <div>Nenhum resultado entre os registros carregados.</div>
          )}
          {limit < visible.length && (
            <div>
              <Button onClick={() => more(limit + 12)}>
                Ver mais registros
              </Button>
            </div>
          )}
          {next
            .filter(
              (x) =>
                !comments || (x.post && (!post || keyOf(x.a, x.post) === post)),
            )
            .map((x) => (
              <div key={keyOf(x.a, x.post)}>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => load(x.a, x.post, x.result.feed?.next)}
                >
                  Carregar mais · {x.a.name} {x.post && "· " + x.post.slice(-6)}
                </Button>
              </div>
            ))}
        </div>
        <aside className={s.stack}>
          {comments ? (
            <div className={c.box}>
              <h3>Publicações · {posts.length}</h3>
              <button
                className={c.post}
                aria-pressed={!post}
                onClick={() => pick("")}
              >
                <Layers size={18} />
                Todas as publicações
              </button>
              <div className="max-h-[54vh] overflow-y-auto">
                {posts.map(({ p, a, key }) => (
                  <button
                    className={c.post}
                    key={key}
                    disabled={busy}
                    aria-pressed={post === key}
                    onClick={() => {
                      pick(key);
                      if (!sources.some((x) => keyOf(x.a, x.post) === key))
                        void load(a, p.id);
                    }}
                  >
                    {p.picture ? (
                      <img
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        src={p.picture}
                        onError={(e) => (e.currentTarget.hidden = true)}
                      />
                    ) : (
                      <ImageIcon size={19} />
                    )}
                    <div className="min-w-0">
                      <small>{a.name}</small>
                      <span>{p.label}</span>
                    </div>
                  </button>
                ))}
              </div>
              {next
                .filter((x) => !x.post)
                .map((x) => (
                  <Button
                    key={x.a.id}
                    variant="outline"
                    disabled={busy}
                    onClick={() => load(x.a, undefined, x.result.feed?.next)}
                  >
                    Mais publicações · {x.a.name}
                  </Button>
                ))}
            </div>
          ) : reviews ? (
            <>
              {google?.result.feed &&
                panel(google, "business", google.result.feed)}
              <div className={c.box}>
                <h3>Notas carregadas</h3>
                {[5, 4, 3, 2, 1].map((n) => {
                  const count = rows.filter((r) => r.i.rating === n).length;
                  return (
                    <div key={n} className={c.row}>
                      {n} ★{" "}
                      <div className={c.track}>
                        <i
                          style={{
                            width:
                              (100 * count) / Math.max(rows.length, 1) + "%",
                          }}
                        />
                      </div>
                      {count}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className={c.box}>
              <h3>Sinais das menções</h3>
              {["Oportunidade", "Positiva", "Atenção", "Revisar"].map((t) => {
                const n = rows.filter((r) => signal(r.i) === t).length;
                return (
                  <button key={t} className={c.post} onClick={() => filter(t)}>
                    {t}
                    <div className={c.track}>
                      <i
                        style={{
                          width: (100 * n) / Math.max(1, rows.length) + "%",
                        }}
                      />
                    </div>
                    {n}
                  </button>
                );
              })}
              <small>
                Estimativas pelo texto. Confira o contexto antes de responder.
              </small>
            </div>
          )}
        </aside>
      </div>
      {rule && (
        <CrmDialog
          title="Regras por palavra-chave"
          icon={Workflow}
          onClose={() => show("")}
        >
          <select
            aria-label="Perfil da regra"
            value={rules}
            onChange={(e) => show(e.target.value)}
          >
            {base
              .filter((x) => x.result.feed)
              .map((x) => (
                <option key={x.a.id} value={x.a.id}>
                  {x.a.name}
                </option>
              ))}
          </select>
          <div className="mt-4" key={rule.a.id}>
            {rule.result.feed && panel(rule, "rules", rule.result.feed)}
          </div>
        </CrmDialog>
      )}
    </div>
  );
}
