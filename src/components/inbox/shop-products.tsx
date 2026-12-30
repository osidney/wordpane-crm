"use client";

import { useState } from "react";
import { BadgeCheck, BookOpen, Check, CheckCheck, Link2, Package, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShopCatalogLogo } from "@/components/ui/shop-catalog-logo";
import type { CatalogRow } from "@/lib/shop-assistance";
import { accessDraft, type ShopDraft } from "./shop-draft";
import { httpsUrl, orderAmount } from "./shop-order-details";
import styles from "./conversation-shop.module.css";

function Photo({ src, small }: { src?: string | null; small?: boolean }) {
  const [failed, setFailed] = useState<string>();
  const url = httpsUrl(src ?? null);
  return <span className={styles.photo} data-small={small} aria-hidden>
    {url && failed !== url ?
      // As imagens externas vêm dos domínios de cada loja. Não encaminhar a URL da conversa.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" width={72} height={72} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(url)}/>
      : <Package size={22} strokeWidth={1.5}/>}
  </span>;
}

export function ShopDraftPreview({ draft, remove }: { draft: ShopDraft; remove: () => void }) {
  return <div className={styles.preview}>
    <Photo small src={draft.imageUrl}/>
    <div className="min-w-0 flex-1" role="status">
      <b className="block truncate text-[13px]" title={draft.title}>{draft.title}</b>
      <span className="block truncate text-xs text-text-2" title={draft.url}>{draft.url ?? "Incluído na resposta"}</span>
    </div>
    <Button type="button" size="icon" variant="ghost" aria-label="Remover link da resposta" onClick={remove}><X size={16}/></Button>
  </div>;
}

export function ProductCard({ rows, activeId, customer, busy, canOperate, canInsert, favorite, prepare, insert, orders }: {
  rows: CatalogRow[];
  activeId?: string;
  customer: string;
  busy: boolean;
  canOperate: boolean;
  canInsert: boolean;
  favorite: (item: CatalogRow) => void;
  prepare: (item: CatalogRow) => void;
  insert: (draft: ShopDraft) => void;
  orders: () => void;
}) {
  const [chosen, choose] = useState(activeId);
  const row = rows.find(item => item.id === chosen) ?? rows.find(item => item.available !== false) ?? rows[0];
  if (!row) return null;
  const price = orderAmount(row.price, row.currency);
  const active = row.id === activeId;
  const sold = row.available === false || row.stock === 0;
  const purchased = row.digital && row.purchased;
  const access = purchased && httpsUrl(row.accessUrl);
  const status = sold ? "Indisponível" : row.digital ? "Checkout disponível"
    : row.provider === "mercadolivre" ? "Anúncio ativo"
    : row.stock != null ? row.stock + " em estoque" : row.available ? "Em estoque" : "Estoque não informado";
  const action = active ? "Na resposta" : row.digital ? "Inserir checkout" : "Inserir";
  const hasOptions = rows.length > 1;
  const add = canInsert && !purchased && <Button type="button" size="sm"
    disabled={busy || sold || !row.url} variant={active ? "secondary" : row.digital ? "default" : "outline"}
    aria-label={action + " · " + row.title + (row.variant ? " · " + row.variant : "")}
    className={styles.insert} data-active={active} onClick={() => prepare(row)}>
    {active ? <Check size={15}/> : <Link2 size={15}/>} {action}
  </Button>;
  return <article className={styles.product} data-wide={row.digital || hasOptions} data-variant={hasOptions && !row.digital && canInsert}>
    <Photo src={row.imageUrl}/>
    <div className={styles.info}>
      <span className={styles.brand}><ShopCatalogLogo provider={row.provider}/><span title={row.store}>{row.platform} · {row.store}</span></span>
      <h3>{row.title}{!hasOptions && row.variant && " · " + row.variant}</h3>
      {!row.digital && <div className={styles.line}>
        {price && <b>{price}</b>}
        <span className={styles.stock} data-sold={sold} data-unknown={row.available == null && row.stock == null}>{status}</span>
      </div>}
      {!hasOptions && row.digital && !purchased && price && <b>{price}</b>}
      {(row.sku || row.sends > 0) && <small>{[row.sku && (row.digital ? "Oferta " : "SKU ") + row.sku,
        row.sends > 0 && row.sends + (row.sends === 1 ? " envio" : " envios")].filter(Boolean).join(" · ")}</small>}
    </div>
    <div className={styles.actions}>
      {canOperate && <Button type="button" size="icon" variant="ghost" disabled={busy}
        className="size-8 text-text-2 aria-pressed:text-warning-text" aria-pressed={row.favorite}
        aria-label={(row.favorite ? "Remover dos favoritos" : "Adicionar aos favoritos") + " · " + row.title}
        onClick={() => favorite(row)}><Star size={16} fill={row.favorite ? "currentColor" : "none"}/></Button>}
      {!row.digital && !hasOptions && add}
    </div>
    {hasOptions && !purchased && <label className={styles.variants}>
      {row.digital ? "Oferta do produtor" : "Variação"}
      <select value={row.id} disabled={busy} onChange={event => choose(event.target.value)}>
        {rows.map(item => <option key={item.id} value={item.id}>
          {[item.variant ?? item.sku ?? item.title, orderAmount(item.price, item.currency),
            item.available === false && "Indisponível"].filter(Boolean).join(" · ")}
        </option>)}
      </select>
    </label>}
    {(row.digital || hasOptions) && <div className={styles.full}>
      {purchased ? <>
        <span className={styles.badge}><CheckCheck size={14}/>{customer} já comprou</span>
        {access ? canInsert && <Button size="sm" variant="outline" type="button" disabled={busy}
          onClick={() => insert(accessDraft(row.title, access, row.imageUrl))}><BookOpen size={15}/>Orientar acesso</Button> :
          <Button type="button" size="sm" variant="outline" onClick={orders}>Ver pedidos</Button>}
      </> : <>
        {row.digital && <span className={styles.badge} data-neutral={sold}>{!sold && <BadgeCheck size={14}/>}{status}</span>}
        {add}
      </>}
    </div>}
  </article>;
}
