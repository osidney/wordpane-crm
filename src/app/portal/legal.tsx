import Link from "next/link";
import { ActionForm } from "@/components/automation/action-form";
import { legalEvents, legalStages } from "@/lib/legal";
import { getSettings } from "@/server/agenda/settings";
import type { PortalMember } from "@/server/customer-portal/access";
import { legalPortal } from "@/server/legal/service";
import { attachLegalPortal } from "./legal-actions";

export async function PortalLegal({member,id}:{member:PortalMember; id?:string}) {
  const [data,{timezone}]=await Promise.all([legalPortal(member,id),getSettings(member.org)]);
  const date=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
  const current=data.current;
  const active=data.list.find(c=>c.id===current?.id)?.stage==="active";
  return <div className="portal-stack">
    <section className="portal-section">
      <h2>Meus casos</h2>
      {data.list.length?data.list.map(c=><Link key={c.id} className="portal-summary-row" href={"/portal?guia=legal&caso="+c.id}>
        <strong>{c.title}</strong><span className="portal-badge">{legalStages[c.stage]}</span>
      </Link>):<p className="portal-empty">Nenhum caso disponível.</p>}
    </section>
    {current&&<>
      <section className="portal-section"><h2>Atualizações</h2>
        {current.updates.length?current.updates.map(u=><div className="portal-data-row" key={u.id}>
          <div><p className="whitespace-pre-wrap break-words">{u.body}</p><small>{date.format(new Date(u.at))}</small></div>
        </div>):<p className="portal-empty">Nenhuma atualização publicada.</p>}
      </section>
      <section className="portal-section"><h2>Compromissos</h2>
        {current.events.length?current.events.map(e=><div className="portal-data-row" key={e.id}>
          <div><strong>{e.title}</strong><small>{legalEvents[e.kind]} · {date.format(new Date(e.at))}</small></div>
        </div>):<p className="portal-empty">Nenhum compromisso publicado.</p>}
      </section>
      <section className="portal-section"><h2>Documentos</h2>
        {current.documents.map(d=><a className="portal-summary-row break-all" key={d.id} href={"/portal/advocacia/documentos/"+d.id}>{d.filename}</a>)}
        {active&&<div className="portal-form"><ActionForm action={attachLegalPortal.bind(null,current.id)} label="Enviar documento">
          <label>Arquivo · até 750 KB<input type="file" name="attachment" required accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"/></label>
        </ActionForm></div>}
      </section>
    </>}
  </div>;
}
