import Link from "next/link";
import { ActionForm } from "@/components/automation/action-form";
import { legalDocumentStates, legalEvents, legalStages } from "@/lib/legal";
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
      <section className="portal-section"><h2>Próximos passos</h2>
        {current.events.find(event=>new Date(event.at).getTime()>Date.now()) ? (() => {
          const event=current.events.find(item=>new Date(item.at).getTime()>Date.now())!;
          return <div className="portal-data-row"><div><strong>{event.title}</strong><small>{date.format(new Date(event.at))}</small></div></div>;
        })() : <p className="portal-empty">Nenhum compromisso futuro publicado.</p>}
        <p className="portal-empty">{current.requests.filter(item=>item.state==="pending"||item.state==="correction").length} documentos aguardando envio.</p>
      </section>
      {current.requests.length>0&&<section className="portal-section"><h2>Documentos solicitados</h2>
        {current.requests.map(item=><div className="portal-data-row" key={item.id}>
          <div className="min-w-0 space-y-2">
            <strong className="break-words">{item.title}</strong><span className="portal-badge">{legalDocumentStates[item.state]}</span>
            {item.instructions&&<p className="break-words text-sm">{item.instructions}</p>}
            {item.reviewNote&&<p className="break-words text-sm">{item.reviewNote}</p>}
            {active&&["pending","correction"].includes(item.state)&&<div className="portal-form">
              <ActionForm action={attachLegalPortal.bind(null,current.id)} label="Enviar arquivo">
                <input type="hidden" name="requestId" value={item.id}/>
                <label>Arquivo · até 750 KB<input type="file" name="attachment" required accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"/></label>
              </ActionForm>
            </div>}
          </div>
        </div>)}
      </section>}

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
