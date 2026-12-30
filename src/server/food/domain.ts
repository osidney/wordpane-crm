import { Resolver } from "node:dns/promises";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";

// O host do CRM conserva o login. Apenas lojas publicadas e com TXT próprio podem desviar a raiz.
export async function foodDomain(host:string|null){
  const domain=host?.toLowerCase().replace(/:\d+$/,"");
  if(!domain||domain===new URL(getEnv().APP_BASE_URL).hostname||domain.length>253||
    !/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/.test(domain)) return null;
  const rows=await getSql()<{id:string;slug:string}[]>`select s.id,s.slug from food_shop s
    join settings_module m on m.organization_id=s.organization_id and m.module='food'
    where s.published and s.domain<>'' and lower(s.domain)=${domain}`;
  if(!rows.length)return null;
  const dns=new Resolver({timeout:1400,tries:1});
  const tokens=await dns.resolveTxt("_wordpane-cardapio."+domain).catch(()=>[]);
  const matches=rows.filter(row=>tokens.some(t=>t.join("")==="wordpane="+row.id));
  return matches.length===1?matches[0]!.slug:null;
}
