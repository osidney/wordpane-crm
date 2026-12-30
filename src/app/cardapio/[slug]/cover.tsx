import { Utensils } from "lucide-react";
import type { CSSProperties } from "react";
import type { PublicShop } from "./portal";
import s from "./delivery.module.css";

export function storeTheme(brand?:string) {
  if(!brand||!/^#[0-9a-f]{6}$/i.test(brand))return;
  const rgb=[1,3,5].map(index=>Number.parseInt(brand.slice(index,index+2),16)/255);
  const [red=0,green=0,blue=0]=rgb.map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);
  const light=red*.2126+green*.7152+blue*.0722>.18;
  return {"--restaurant":brand,"--surface":light?"color-mix(in srgb, "+brand+" 40%, #110804)":brand} as CSSProperties;
}

export function Cover({shop}:{shop:Pick<PublicShop,"cover"|"logo"|"name"|"description">}) {
  return <header className={s.cover}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {shop.cover?<img className={s.art} src={shop.cover} alt="" referrerPolicy="no-referrer"/>:<Utensils className={s.motif} aria-hidden/>}
    <div>
      <span className={s.kicker}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {shop.logo&&<img src={shop.logo} alt="" width={36} height={36} referrerPolicy="no-referrer"/>}
        Cardápio digital
      </span>
      <h1>{shop.name}</h1>
      {shop.description&&<p>{shop.description}</p>}
    </div>
  </header>;
}
