import type { InboxEmail } from "./zernio-inbox";
export const portalStates = {
  open: "Aberta",
  progress: "Em andamento",
  waiting: "Aguardando cliente",
  resolved: "Resolvida",
};
export type PortalRow = {
  id: string;
  title: string;
  serviceName?: string | null;
  name: string;
  preview: string;
  time: string;
  status: keyof typeof portalStates;
  assigneeId: string | null;
  lastId: string;
  author: string;
  unread: boolean;
};
export function portalOrigin(title: string) {
  if (/^Dúvida na aula /i.test(title)) return "Aula";
  if (/^Orçamento · /i.test(title)) return "Orçamento";
  if (
    /^(Troca de plano|Cancelamento|Alteração|Contrato|Solicitação de cancelamento)/i.test(
      title,
    )
  )
    return "Contrato";
  return "Solicitação";
}
export function portalItem(r: PortalRow): InboxEmail {
  return {
    portal: r,
    account: {
      platform: "portal",
      accountId: "portal",
      name: "Portal do cliente",
    },
    key: "portal:" + r.id,
    id: r.id,
    proof: "",
    assigneeId: r.assigneeId,
    archived: r.status === "resolved",
    time: r.time,
    name: r.name,
    subject: r.serviceName ? r.serviceName + " · " + r.title : r.title,
    preview: r.preview,
    unread: r.unread && r.status !== "resolved",
  };
}
export const portalHref = (id: string) =>
  "/inbox?portal=" + encodeURIComponent(id);
