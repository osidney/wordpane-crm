import {Central} from "@/components/agent/central";
import {requireSession} from "@/lib/auth/session";
import { AgentClient } from "@/components/agent/agent-client";

export const dynamic = "force-dynamic";

export default async function AgentPage({searchParams}:{searchParams:Promise<{aba?:string}>}) {
  const session=await requireSession();
  if(session.role==="owner")return <Central knowledge={(await searchParams).aba==="conhecimento"} />;
  return <AgentClient />;
}
