"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FileText, Plus, Trash2, PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { brl, type Product } from "@/lib/proposals";
import {
  suggest,
  priced,
  discounted,
  type Offers,
  type Offer,
} from "@/lib/agent-offers";
import { box, muted, field, Field, Select, grid, row, stamp } from "./team-ui";
const path = "/api/agent/sales-offers";
export function SalesOffers({ conversation }: { conversation: string }) {
  return <Composer key={conversation} conversation={conversation} />;
}
function Composer({ conversation }: { conversation: string }) {
  const [data, set] = useState<Offers>();
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [saved, save] = useState("");
  const [selected, pick] = useState(""),
    [discount, rate] = useState(0),
    [items, update] = useState<Offer["items"]>([]);
  const [approval, ask] = useState<Offer>(),
    [id, key] = useState("");
  const [base, choose] = useState(""),
    [extra, select] = useState(""),
    [reason, write] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    fetch(path + "?conversation=" + encodeURIComponent(conversation), {
      signal: ctl.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error?.message);
        set(d);
      })
      .catch((e) => {
        if (!ctl.signal.aborted)
          fail(e.message || "Falha ao carregar catálogo.");
      });
    return () => ctl.abort();
  }, [conversation]);
  function edit(next: Offer["items"]) {
    update(next);
    ask(undefined);
    key(crypto.randomUUID());
    fail("");
  }
  function add(p: Product) {
    edit([...items, { id: p.id, unitCents: p.unitCents, quantity: 1 }]);
    pick("");
  }
  async function act(body: Record<string, unknown>) {
    wait(true);
    fail("");
    try {
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, conversation }),
      });
      const result = await r.json();
      if (!r.ok)
        throw Error(
          result.error?.message || "Confira os dados e tente novamente.",
        );
      if (result.approval) ask({ id, items, discount });
      else if (result.proposal) {
        save(result.proposal);
        edit([]);
        rate(0);
      } else {
        set(result);
        if (body.op === "link") {
          select("");
          write("");
        }
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      wait(false);
    }
  }
  if (!data) return <p className={muted}>{error || "Carregando catálogo…"}</p>;
  const products = data.products;
  const byId = (id: string) => products.find((p) => p.id === id);
  const ids = items.map((i) => i.id);
  const choices = products
    .filter((p) => !ids.includes(p.id))
    .map((p) => ({ id: p.id, name: p.name + " · " + brl(p.unitCents) }));
  const total = priced(items, discount);
  return (
    <section className={box + " grid gap-3"}>
      <div className={row}>
        <h3 className="flex items-center gap-2 font-semibold">
          <FileText size={16} />
          Proposta comercial
        </h3>
        <Link className={stamp} href="/propostas?catalogo=1">
          Catálogo
        </Link>
      </div>
      {saved && (
        <Link className={stamp} href={"/propostas?id=" + saved}>
          Abrir rascunho criado →
        </Link>
      )}
      {!products.length ? (
        <p className={muted}>
          Adicione produtos ativos com preço ao catálogo para criar uma
          proposta.
        </p>
      ) : (
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <div className="grid min-w-0 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Select
              label="Produto ou serviço"
              options={choices}
              blank="Escolha um item"
              value={selected}
              set={pick}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!byId(selected) || items.length >= 100}
              onClick={() => add(byId(selected)!)}
            >
              <Plus size={14} />
              Adicionar
            </Button>
          </div>
          {items.map((i) => (
            <div
              key={i.id}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_5rem_auto] items-center gap-2 border-t pt-2"
            >
              <div className="min-w-0 break-words">
                <strong>{byId(i.id)?.name ?? "Produto indisponível"}</strong>
                <p className={muted}>
                  {brl(discounted(i.unitCents, discount) * i.quantity)}
                </p>
              </div>
              <Field label="Qtd.">
                <input
                  className={field}
                  type="number"
                  min={1}
                  max={100000}
                  value={i.quantity || ""}
                  onChange={(e) =>
                    edit(
                      items.map((v) =>
                        v === i
                          ? { ...v, quantity: Number(e.target.value) }
                          : v,
                      ),
                    )
                  }
                />
              </Field>
              <Button
                size="sm"
                variant="ghost"
                aria-label={"Remover " + byId(i.id)?.name}
                onClick={() => edit(items.filter((v) => v !== i))}
              >
                <Trash2 size={15} />
              </Button>
            </div>
          ))}
          {suggest(data, ids).map((s) => (
            <div
              key={s.extra.id}
              className="rounded-xl bg-subtle p-3 break-words"
            >
              <div className={stamp}>
                <PackagePlus size={14} />
                Venda complementar
              </div>
              <p className="my-1 font-semibold">
                {s.extra.name} · {brl(s.extra.unitCents)}
              </p>
              <p className={muted}>
                Para {s.base.name} · {s.reason}
              </p>
              <div className="mt-2 flex flex-wrap justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => act({ op: "decline", extra: s.extra.id })}
                >
                  Recusar nesta conversa
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={items.length >= 100}
                  onClick={() => add(s.extra)}
                >
                  Incluir na proposta
                </Button>
              </div>
            </div>
          ))}
          {!!items.length && (
            <>
              <div className={grid}>
                <Field label="Desconto geral (%)">
                  <input
                    type="number"
                    className={field}
                    min={0}
                    max={50}
                    value={discount}
                    onChange={(e) => {
                      rate(Number(e.target.value));
                      edit(items);
                    }}
                  />
                </Field>
                <div className="self-end">
                  <span className={muted}>Total da proposta</span>
                  <strong className="block text-lg">{brl(total)}</strong>
                </div>
              </div>
              <p className={muted}>
                {data.agent} · Alçada de {data.limit}%. Até 50% com aprovação do
                proprietário. O rascunho não envia mensagens nem gera cobrança.
              </p>
              {approval ? (
                <div className="grid gap-2 rounded-xl border p-3">
                  <strong>Aprovação do proprietário</strong>
                  <p>
                    O desconto de {discount}% excede a alçada. Autorizar esta
                    exceção para o total de {brl(total)}?
                  </p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => edit(items)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      size="sm"
                      onClick={() =>
                        act({ op: "draft", order: approval, approve: true })
                      }
                    >
                      Aprovar e criar rascunho
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    disabled={
                      discount < 0 ||
                      discount > 50 ||
                      !Number.isInteger(discount) ||
                      total <= 0 ||
                      total > 2147483647 ||
                      items.some(
                        (i) =>
                          !byId(i.id) ||
                          i.quantity < 1 ||
                          i.quantity > 100000 ||
                          !Number.isInteger(i.quantity),
                      )
                    }
                    onClick={() =>
                      act({
                        op: "draft",
                        order: { id, discount, items },
                        approve: false,
                      })
                    }
                  >
                    {discount > data.limit
                      ? "Solicitar aprovação"
                      : "Criar rascunho"}
                  </Button>
                </div>
              )}
            </>
          )}
          {products.length > 1 && (
            <details className="min-w-0 border-t pt-3">
              <summary className="cursor-pointer font-semibold">
                Configurar vendas complementares
              </summary>
              <div className="mt-3 grid min-w-0 gap-3">
                <p className={muted}>
                  Defina combinações compatíveis para toda a empresa. A equipe
                  decide se inclui cada sugestão.
                </p>
                <div className={grid}>
                  <Select
                    label="Item principal"
                    options={products}
                    value={base}
                    blank="Selecionar"
                    set={(v) => {
                      choose(v);
                      select("");
                    }}
                  />
                  <Select
                    label="Complemento"
                    options={products.filter((p) => p.id !== base)}
                    value={extra}
                    blank="Selecionar"
                    set={select}
                  />
                </div>
                <Field label="Por que são compatíveis?">
                  <input
                    className={field}
                    value={reason}
                    maxLength={200}
                    onChange={(e) => write(e.target.value)}
                  />
                </Field>
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!base || !extra || reason.trim().length < 3}
                    onClick={() => act({ op: "link", base, extra, reason })}
                  >
                    Salvar combinação
                  </Button>
                </div>
                {data.pairs
                  .filter((p) => byId(p.base) && byId(p.extra))
                  .map((p) => (
                    <div key={p.base + p.extra} className={row}>
                      <div className="min-w-0 break-words">
                        {byId(p.base)?.name} → {byId(p.extra)?.name}
                        <p className={muted}>{p.reason}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          act({ op: "unlink", base: p.base, extra: p.extra })
                        }
                      >
                        Remover combinação
                      </Button>
                    </div>
                  ))}
              </div>
            </details>
          )}
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
