import { AsyncLocalStorage } from "node:async_hooks";

type InvitationDelivery = { org: string; userId: string; delivered: boolean; recovery?: boolean; platformRelay?: { email:string; token?:string } };

const globalForMail = globalThis as typeof globalThis & {
  crmInvitationDelivery?: AsyncLocalStorage<InvitationDelivery>;
};

export const invitationDelivery = globalForMail.crmInvitationDelivery ??=
  new AsyncLocalStorage<InvitationDelivery>();
