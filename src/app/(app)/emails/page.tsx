import { notFound } from "next/navigation";
import { verticalActive } from "@/server/verticals/access";
import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { MailboxWorkspace } from "@/components/mailbox/workspace";
import { mailboxAdmin, mailboxEnabled } from "@/server/mailbox/access";
import { agendaEnabled } from "@/server/agenda/flag";
import { tasksEnabled } from "@/server/tasks/access";

export default async function Emails({searchParams}:{searchParams:Promise<{thread?:string;to?:string;message?:string;prospect?:string;nota?:string}>}) {
  const session=await getSessionOrNull();
  if(!session||!canUseModule(session,"mailbox")||!await mailboxEnabled(session.organizationId)) notFound();
  const {thread,to,message,prospect,nota}=await searchParams;
  return <MailboxWorkspace key={nota} initialThread={z.uuid().safeParse(thread).data} initialMessage={z.uuid().safeParse(message).data}
    prospect={canUseModule(session,"prospecting") ? z.uuid().safeParse(prospect).data : undefined}
    initialRecipient={z.email().max(254).safeParse(to).data} features={{
      legal:canUseModule(session,"legal",true)&&canUseModule(session,"contacts")&&await verticalActive(session.organizationId,"legal"),
      write:canUseModule(session,"mailbox",true),
      settings:mailboxAdmin(session),contacts:canUseModule(session,"contacts",true),
      pipeline:canUseModule(session,"pipeline",true),
      task:canUseModule(session,"tasks",true)&&await tasksEnabled(session.organizationId),
      agenda:canUseModule(session,"calendar",true)&&agendaEnabled(),
    }}/>;
}
