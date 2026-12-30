"use client";

import { Check, ChevronRight, MessagesSquare, RefreshCw, SlidersHorizontal, Store } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BusinessSection } from "@/components/ui/business-workspace";
import { Button, buttonVariants } from "@/components/ui/button";
import { formFieldClass } from "@/components/ui/form-field";
import { ShopCatalogLogo } from "@/components/ui/shop-catalog-logo";
import type { ShopCatalogSettings } from "@/lib/shop-catalog";
import { cn } from "@/lib/utils";
import styles from "./catalog.module.css";

const details = {
  woocommerce: {
    items: "Produtos e variações", target: "Link público do produto",
    hint: "Use uma chave com acesso de leitura aos produtos e às variações.",
  },
  shopify: {
    items: "Produtos e estoque", target: "Página da loja virtual",
    hint: "Só aparecem produtos publicados na loja virtual com endereço disponível.",
  },
  nuvemshop: {
    items: "Produtos e variações", target: "Link da vitrine",
    hint: "Confira se o aplicativo tem permissão para ler os produtos da loja.",
  },
  mercadolivre: {
    items: "Anúncios ativos", target: "Anúncio no Mercado Livre",
    hint: "O estoque informado pode ser aproximado. Confirme a disponibilidade no anúncio.",
  },
  hotmart: {
    items: "Produtos e ofertas", target: "Checkout da oferta",
    hint: "As compras chegam pelo webhook. Para consultar ofertas, use as credenciais da API da conta de produtor.",
  },
};
const endpoint = "/api/settings/shop-catalog";
const format = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function Badge({ ok, label, warning }: { ok?: boolean; label: string; warning?: boolean }) {
  return <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium",
    warning ? "bg-warning-tint text-warning-text" : ok ? "bg-success-tint text-success-text" : "bg-subtle text-text-2")}>
    {ok && <Check size={13} aria-hidden/>}{label}
  </span>;
}

function stateLabel(shop: ShopCatalogSettings) {
  if (!shop.enabled) return shop.digital ? "Só compras" : "Só pedidos";
  if (shop.syncing) return "Atualizando";
  if (shop.error || !shop.fresh) return "Revisar";
  return "Ativa";
}

function Heading({ config, title, subtitle }: { config?: boolean; title: string; subtitle: string }) {
  const Icon = config ? SlidersHorizontal : Store;
  return <span className="flex items-center gap-2.5">
    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text"><Icon size={17} aria-hidden/></span>
    <span className="min-w-0">{title}
      {config ? <span className="mt-0.5 block text-xs font-normal tracking-normal text-text-2">{subtitle}</span>
        : <span className="ml-2 inline-block rounded-md bg-subtle px-2 py-1 text-xs text-text-2">{subtitle}</span>}
    </span>
  </span>;
}

type Props = {
  initial: ShopCatalogSettings[];
  agent: boolean;
  connection?: string;
  conversation?: string;
};

export function CatalogSettings({ initial, connection, conversation, agent }: Props) {
  const [shops, setShops] = useState(initial);
  const [selected, select] = useState(connection);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState<{enabled?: boolean; aiEnabled?: boolean} | null>(null);
  const pending = saving !== null;
  const [error, setError] = useState("");
  const shop = shops.find(s => s.id === selected) ?? shops[0];
  const polling = shops.some(s => s.syncing);
  useEffect(() => {
    if (!polling || pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const result: { connections: ShopCatalogSettings[] } = await response.json();
        if (!controller.signal.aborted) {
          setShops(result.connections);
          setError("");
        }
      } catch {
        if (!controller.signal.aborted) setError("Não foi possível consultar a sincronização. Tentando novamente…");
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 3000);
    };
    timer = setTimeout(poll, 2000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [polling, pending]);

  if (!shop) return <BusinessSection title="Conexões">
    <p className="text-sm text-text-2">Conecte uma loja WooCommerce, Shopify, Nuvemshop ou Mercado Livre para consultar produtos no atendimento. Para ofertas digitais, conecte uma conta de produtor da Hotmart.</p>
    <div className="flex flex-wrap gap-2">
      <Link className={buttonVariants()} href="/settings/modules/shop_orders">Conectar loja</Link>
      <Link className={buttonVariants({variant:"outline"})} href="/settings/modules/shop_orders?guia=digital">Conectar Hotmart</Link>
    </div>
  </BusinessSection>;

  const info = details[shop.provider];
  const back = new URLSearchParams({ loja: shop.id });
  if (conversation) back.set("conversation", conversation);
  const change = async (settings?: {enabled: boolean; aiEnabled?: boolean; credentials?: {clientId: string; clientSecret: string}}) => {
    setSaving({enabled: settings?.enabled, aiEnabled: settings?.aiEnabled});
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: settings ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId: shop.id, ...settings }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error?.message ?? "Não foi possível atualizar esta conexão.");
        return;
      }
      setShops(data.connections);
      setEditing(false);
    } catch { setError("Não foi possível atualizar a conexão. Confira sua internet e tente novamente."); }
    finally { setSaving(null); }
  };

  return <div className={styles.container}><div className={styles.columns}>
    <BusinessSection title={<Heading title="Conexões" subtitle={String(shops.length)}/>}>
      <div className="grid gap-1.5">
        {shops.map(s => <button key={s.id} type="button" aria-pressed={shop.id === s.id} disabled={pending}
          className={styles.shop} onClick={() => { select(s.id); setEditing(false); setError(""); }}>
          <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-card"><ShopCatalogLogo provider={s.provider}/></span>
          <span className="min-w-0 flex-1"><strong className="block text-sm font-semibold">{s.name}</strong>
            <span className="block text-xs text-text-2">{s.platform}</span></span>
          <Badge label={stateLabel(s)} ok={s.fresh && !s.error && !s.syncing} warning={s.enabled && !s.syncing && (!s.fresh || !!s.error)}/>
          <ChevronRight size={16} className="shrink-0" aria-hidden/>
        </button>)}
      </div>
    </BusinessSection>
    <BusinessSection title={<Heading config title={shop.name} subtitle={shop.platform + (shop.digital ? " · Conta do produtor" : " · Loja conectada")}/>}>
      <div key={shop.id} className="grid divide-y text-sm" aria-busy={pending}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <strong className="font-semibold">{shop.digital ? "Compras e assinaturas" : "Pedidos e entregas"}</strong>
          <Badge label={shop.ordersError ? "Revisar conexão" : shop.ordersSyncedAt ? (shop.digital ? "Webhook" : "Conectado") : shop.digital ? "Aguardando evento" : "Aguardando pedidos"}
            ok={!!shop.ordersSyncedAt && !shop.ordersError} warning={!!shop.ordersError}/>
        </div>
        <div className="grid gap-2 py-3" role="status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="font-semibold">{info.items}</strong>
            <Badge label={!shop.enabled ? "Desativado" : shop.syncing ? "Sincronizando…" : shop.error ? "Falha na consulta" : shop.fresh ? "API autorizada" : "Desatualizado"}
              ok={shop.fresh && !shop.syncing && !shop.error} warning={shop.enabled && !shop.syncing && (!shop.fresh || !!shop.error)}/>
          </div>
          {shop.syncedAt && <p className="text-xs text-text-2">{shop.count} {shop.count === 1 ? "item" : "itens"} · Última atualização em {format.format(new Date(shop.syncedAt))}</p>}
          {!shop.syncing && shop.error && <p className="text-xs text-danger-text">{shop.error}</p>}
          {shop.syncedAt && !shop.fresh && <p className="text-xs text-warning-text">O catálogo está oculto até a próxima atualização.</p>}
          {shop.enabled && <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={pending || shop.syncing} onClick={() => void change()}>
            <RefreshCw size={14} aria-hidden className={shop.syncing ? "animate-spin" : ""}/>Sincronizar catálogo
          </Button>}
        </div>
        <label className={styles.toggle}>
          <span><strong className="block font-semibold">Mostrar na conversa</strong>
            <span className="text-xs text-text-2">{shop.digital ? "Ofertas de produtos digitais" : "Produtos do catálogo"}</span></span>
          <input type="checkbox" checked={saving?.enabled ?? (shop.enabled || editing)} disabled={pending}
            onChange={e => {
              if (shop.digital && !shop.hasCredentials) setEditing(e.target.checked);
              else void change({ enabled: e.target.checked });
            }}/>
        </label>
        {shop.digital && (shop.enabled || editing) && <div className="grid gap-2 py-3">
          {editing ? <form className="grid gap-3" onSubmit={e => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            void change({enabled: true, credentials: {
              clientId: String(fields.get("clientId")), clientSecret: String(fields.get("clientSecret")),
            }});
          }}>
            <p className="text-xs text-text-2">Use as credenciais de API de um produtor Hotmart com acesso aos produtos e às ofertas desta conta.</p>
            <label className="grid gap-1 text-xs">Client ID
              <input type="password" required maxLength={1024} name="clientId" autoComplete="new-password" className={formFieldClass}/></label>
            <label className="grid gap-1 text-xs">Client Secret
              <input type="password" required maxLength={3000} name="clientSecret" autoComplete="new-password" className={formFieldClass}/></label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={pending}>{pending ? "Salvando…" : "Salvar e sincronizar"}</Button>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setEditing(false)}>Cancelar</Button>
            </div>
          </form> : <>
            <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={pending} onClick={() => setEditing(true)}>Trocar credenciais da API</Button>
            <p className="text-xs text-text-2">Desativar a exibição remove as credenciais do catálogo. O webhook continua recebendo compras.</p>
          </>}
        </div>}
        {agent && shop.enabled && <label className={styles.toggle}>
          <span><strong className="block font-semibold">Permitir sugestões e links pela IA</strong>
            <span className="text-xs text-text-2">Somente nas conversas em que o agente pode atuar.</span></span>
          <input type="checkbox" checked={saving?.aiEnabled ?? shop.aiEnabled} disabled={pending || editing}
            onChange={e => void change({enabled: true, aiEnabled: e.target.checked})}/>
        </label>}
        <div className="pt-3">
          <span className="text-xs text-text-2">Destino do link</span>
          <strong className="mt-0.5 block font-semibold">{info.target}</strong>
          <p className="mt-3 rounded-lg bg-subtle p-3 text-xs leading-relaxed text-text-2">{info.hint}</p>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      <Link href={"/inbox?" + back} className={buttonVariants()}><MessagesSquare size={16} aria-hidden/>Ver no atendimento</Link>
    </BusinessSection>
  </div></div>;
}
