import { PortalForm } from "@/components/customer-portal/forms";
import { agencyDeliveryStates, agencyPortalView, agencyProjectStates } from "@/server/agency/service";
import { respondToAgencyDelivery } from "./actions";

export async function AgencyPortal({ org, contactId, canApprove = true }: { org: string; contactId: string; canApprove?: boolean }) {
  const projects = await agencyPortalView(org, contactId);
  return <div className="portal-stack">
    {!projects.length && <section className="portal-section"><h2>Projetos</h2><p className="portal-empty">Nenhum projeto compartilhado com você.</p></section>}
    {projects.map(project => <section className="portal-section" key={project.id} id={"projeto-" + project.id}>
      <h2>{project.title}</h2>
      <p className="portal-empty">{project.account} · {agencyProjectStates[project.state]}
        {project.due ? " · Prazo " + project.due.split("-").reverse().join("/") : ""}</p>
      {project.progress && <div className="mt-2 space-y-1">
        <p className="text-sm">Etapas concluídas · {project.progress.done} de {project.progress.total}</p>
        <progress aria-label="Progresso do projeto" max={project.progress.total} value={project.progress.done}/>
      </div>}
      {!!project.summary && <p className="whitespace-pre-wrap break-words">{project.summary}</p>}
      {project.deliveries.map(delivery => <div className="portal-data-row items-start" key={delivery.id} id={"entrega-" + delivery.id}>
        <div>
          <strong>{delivery.title}</strong>
          {!!delivery.description && <p className="whitespace-pre-wrap break-words">{delivery.description}</p>}
          {delivery.due && <small>Prazo · {delivery.due.split("-").reverse().join("/")}</small>}
          {delivery.artifactUrl && <a className="portal-inline mt-2" href={delivery.artifactUrl} target="_blank" rel="noreferrer">Abrir arquivo</a>}
          {!!delivery.note && <p className="mt-2 whitespace-pre-wrap break-words text-sm">Ajustes solicitados · {delivery.note}</p>}
          {canApprove && project.canApprove && delivery.state === "review" &&
            <PortalForm action={respondToAgencyDelivery} label="Registrar decisão">
              <input type="hidden" name="delivery" value={delivery.id} />
              <label>Sua decisão<select name="decision" defaultValue="approved">
                <option value="approved">Aprovar entrega</option><option value="changes">Solicitar ajustes</option>
              </select></label>
              <label>Observação<textarea name="note" rows={3} maxLength={3000} /></label>
            </PortalForm>}
        </div>
        <span className="portal-badge">{agencyDeliveryStates[delivery.state]}</span>
      </div>)}
    </section>)}
  </div>;
}
