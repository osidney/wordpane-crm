import {AgentWorkspace} from "@/components/agent/agent-workspace";
import {requireSession} from "@/lib/auth/session";
import { AgentClient } from "@/components/agent/agent-client";

export const dynamic = "force-dynamic";

export default async function AgentPage({searchParams}:{searchParams:Promise<{aba?:string}>}) {
  const session=await requireSession();
  if(session.role==="owner")return <AgentWorkspace initialTab={(await searchParams).aba} />;
  return <AgentClient />;
}
