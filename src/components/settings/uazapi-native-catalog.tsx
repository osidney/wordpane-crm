"use client";

import { useEffect,useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { NativeCatalogProduct } from "@/lib/uazapi-catalog";

type Account = {key:string;name:string;connected:boolean};
type LocalProduct = {id:string;name:string;imageUrl:string;source:"proposals"|"food"};
const endpoint = "/api/uazapi/catalog";
const select = "min-h-10 rounded-xl border bg-background px-3 text-sm";

export function UazapiNativeCatalog({ accounts,products,initial }: {
  accounts:Account[];products:LocalProduct[];initial?:string;
}) {
  const [account,setAccount] = useState(accounts.find(a=>a.connected)?.key ?? accounts[0]?.key ?? "");
  const [selected,setSelected] = useState(products.find(p=>p.id===initial)?.id ?? "");
  const [image,setImage] = useState(products.find(p=>p.id===initial)?.imageUrl ?? "");
  const [items,setItems] = useState<NativeCatalogProduct[]>([]);
  const [next,setNext] = useState("");
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  const [saving,setSaving] = useState(false);
  const [loading,setLoading] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [cursor,setCursor] = useState("");
  useEffect(() => {
    if (!account) return;
    const abort = new AbortController();
    setLoading(true);
    setError("");
    fetch(endpoint+"?"+new URLSearchParams({account,...(cursor ? {after:cursor} : {})}), {
      cache:"no-store",signal:abort.signal,
    }).then(async response => {
      const value = await response.json();
      if (!response.ok) throw Error(value.error?.message ?? "Falha ao consultar o catálogo.");
      if (!abort.signal.aborted) {
        setItems(previous=>cursor ? [...new Map([...previous,...value.products].map((p:NativeCatalogProduct)=>[p.id,p])).values()] : value.products);
        setNext(value.next ?? "");
      }
    }).catch(error => { if (!abort.signal.aborted) setError(error.message); })
      .finally(()=>{ if (!abort.signal.aborted) setLoading(false); });
    return ()=>abort.abort();
  },[account,cursor,refresh]);

  async function publish(event:React.FormEvent) {
    event.preventDefault();
    const product = products.find(p=>p.id===selected);
    if (saving || !product || !account) return;
    setSaving(true);setError("");setNotice("");
    try {
      const response=await fetch(endpoint,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({account,productId:product.id,source:product.source,imageUrl:image.trim()}),
      });
      const value=await response.json();
      if (!response.ok) throw Error(value.error?.message ?? "Falha ao publicar o produto.");
      setNotice(value.updated ? "Produto atualizado no catálogo do WhatsApp." : "Produto cadastrado no catálogo do WhatsApp.");
      setCursor("");setRefresh(current=>current+1);
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao publicar o produto."); }
    finally { setSaving(false); }
  }

  return <div className="grid gap-4">
    {accounts.length ? <label className="grid max-w-lg gap-1 font-medium">Conexão WhatsApp Business
      <select className={select} value={account} disabled={saving} onChange={e=>{
        setItems([]);setNext("");setCursor("");setNotice("");setAccount(e.target.value);
      }}>
        {accounts.map(a=><option key={a.key} value={a.key}>{a.name}{a.connected ? "" : " · Desconectada"}</option>)}
      </select>
    </label> : <p className="text-sm text-text-3">Conecte uma instância Uazapi em Conexões WhatsApp para usar o catálogo.</p>}
    {products.length > 0 && account && <form onSubmit={publish} className="grid gap-3 rounded-xl border bg-subtle p-4">
      <h2 className="font-semibold">Publicar produto do CRM</h2>
      <label className="grid gap-1 text-sm">Produto do CRM
        <select className={select} required value={selected} disabled={saving} onChange={e=>{
          setSelected(e.target.value);
          setImage(products.find(p=>p.id===e.target.value)?.imageUrl ?? "");
        }}>
          <option value="">Escolher produto</option>
          {(["proposals","food"] as const).map(source=>{
            const group = products.filter(p=>p.source===source);
            return group.length>0 && <optgroup key={source} label={source==="proposals" ? "Propostas e Agro" : "Cardápio e Pedidos"}>
              {group.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
            </optgroup>;
          })}
        </select>
      </label>
      <label className="grid gap-1 text-sm">URL pública da imagem
        <Input type="url" placeholder="https://" required maxLength={2048} value={image} disabled={saving} onChange={e=>setImage(e.target.value)}/>
      </label>
      <p className="text-sm text-text-3">A publicação usa o nome, a descrição, o preço e a imagem informada. Se o produto já foi publicado por aqui nessa conta, ele será atualizado.</p>
      <Button className="justify-self-start" disabled={saving || !selected}>{saving ? "Publicando…" : "Publicar ou atualizar"}</Button>
    </form>}
    {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {account && <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Produtos no WhatsApp</h2>
        <Button type="button" variant="outline" size="sm" disabled={loading || saving}
          onClick={()=>{setCursor("");setRefresh(current=>current+1);}}>Atualizar lista</Button>
      </div>
      {loading && <p role="status" className="text-sm text-text-3">Consultando catálogo…</p>}
      {!loading && !error && !items.length && <p className="text-sm text-text-3">Nenhum produto encontrado.</p>}
      <ul className="divide-y rounded-xl border">
        {items.map(p=><li key={p.id} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm">
          <span className="min-w-0 break-words font-medium">{p.name}</span>
          <span className="text-text-3">{[p.priceLabel,p.hidden && "Oculto",p.restricted && "Restrito"].filter(Boolean).join(" · ")}</span>
        </li>)}
      </ul>
      {!!next && <Button type="button" className="justify-self-start" variant="outline" disabled={loading || saving}
        onClick={()=>setCursor(next)}>Carregar mais</Button>}
    </section>}
  </div>;
}
