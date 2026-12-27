import { formFieldClass } from "@/components/ui/form-field";
import { ProjectDialog } from "../projetos/dialog";
import { agencyAction } from "./actions";

type Revision = {
  id: string;
  title: string;
  description: string;
  due: string | null;
  note: string;
  state: string;
};

export function DeliveryRevision({ delivery, artifact, project, account }: {
  delivery: Revision; artifact: string | null; project: string; account?: string;
}) {
  if (delivery.state !== "changes" && delivery.state !== "draft") return null;
  const resend = delivery.state === "changes";
  return <ProjectDialog title={resend ? "Revisar e reenviar" : "Editar rascunho"} icon="delivery"
    label={resend ? "Reenviar para aprovação" : "Salvar rascunho"} action={account ? agencyAction : undefined}>
    <input type="hidden" name="op" value="reviseDelivery"/>
    <input type="hidden" name="previous" value={delivery.state}/>
    <input type="hidden" name="project" value={project}/>
    <input type="hidden" name="delivery" value={delivery.id}/>
    {account && <input type="hidden" name="account" value={account}/>}
    {resend && <p className="whitespace-pre-wrap rounded-xl bg-subtle p-3 text-sm">
      <strong className="block">Ajustes solicitados</strong>{delivery.note}
    </p>}
    <label className="grid gap-1 text-sm">Nome da entrega
      <input className={formFieldClass} name="title" required maxLength={140} defaultValue={delivery.title} data-dialog-autofocus/>
    </label>
    <label className="grid gap-1 text-sm">Descrição para o cliente
      <textarea className={formFieldClass} name="description" maxLength={4000} rows={3} defaultValue={delivery.description}/>
    </label>
    <label className="grid gap-1 text-sm">Link HTTPS da entrega
      <input className={formFieldClass} name="artifact" type="url" maxLength={2048} placeholder="https://" defaultValue={artifact ?? ""}/>
    </label>
    <label className="grid gap-1 text-sm">Prazo
      <input className={formFieldClass} name="due" type="date" defaultValue={delivery.due ?? ""}/>
    </label>
    {resend && <p className="text-xs text-text-2">Ao reenviar, a nova versão ficará disponível no portal para aprovação.</p>}
  </ProjectDialog>;
}
