"use client";

import { useActionState, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formFieldClass as field } from "@/components/ui/form-field";
import { type ShopProvider, shopProviders } from "@/lib/shop-orders";
import { createShopConnection, synchronizeShop } from "./actions";

export function ShopConnectionForm() {
  const [platform,setPlatform] = useState<ShopProvider>("nuvemshop");
  const [state,action,pending] = useActionState(createShopConnection,{message:""});
  const config = shopProviders[platform];
  return <form action={action} className="grid gap-4 sm:grid-cols-2">
    <label className="grid gap-1.5 text-sm">Plataforma
      <select name="provider" className={field} value={platform} onChange={e=>setPlatform(e.target.value as ShopProvider)}>
        {Object.entries(shopProviders).map(([id,item])=><option key={id} value={id}>{item.name}</option>)}
      </select>
    </label>
    <label className="grid gap-1.5 text-sm">Nome da conexão<input name="name" className={field} required maxLength={80}/></label>
    <label key={platform+"account"} className="grid gap-1.5 text-sm">{config.account}<input name="account" className={field} required maxLength={260}/></label>
    <label key={platform+"token"} className="grid gap-1.5 text-sm">{config.token}<input name="token" type="password" autoComplete="new-password" className={field} required maxLength={3000}/></label>
    {"secret" in config&&<label key={platform+"secret"} className="grid gap-1.5 text-sm">{config.secret}<input name="secret" type="password" autoComplete="new-password" className={field} maxLength={3000} required/></label>}
    {"partner" in config&&<label key={platform+"partner"} className="grid gap-1.5 text-sm">{config.partner}<input name="partner" inputMode="numeric" className={field} maxLength={20} required/></label>}
    <div className="space-y-2 sm:col-span-2">
      <Button disabled={pending}>{pending?"Salvando…":"Salvar conexão"}</Button>
      {state.message&&<p role={state.error?"alert":"status"} className={state.error?"text-sm text-danger-text":"text-sm text-text-2"}>{state.message}</p>}
    </div>
  </form>;
}

export function ShopSyncForm({id}:{id:string}) {
  const [state,action,pending] = useActionState(synchronizeShop,{message:""});
  return <form action={action} className="space-y-1">
    <input type="hidden" name="shop" value={id}/>
    <Button variant="outline" size="sm" disabled={pending}><RefreshCw size={14} aria-hidden/>{pending?"Sincronizando…":"Sincronizar"}</Button>
    {state.message&&<p role={state.error?"alert":"status"} className={state.error?"text-sm text-danger-text":"text-sm text-text-2"}>{state.message}</p>}
  </form>;
}
