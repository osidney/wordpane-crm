import {Central} from "@/components/agent/central";
import {requireSession} from "@/lib/auth/session";
import { LabClient } from "@/components/lab/lab-client";

export const dynamic = "force-dynamic";

export default async function LabPage({searchParams}:{searchParams:Promise<{aba?:string}>}) {
  const session=await requireSession();
  if(session.role==="owner")return <Central lab learning={(await searchParams).aba==="aprendizado"}/>;
  return <LabClient />;
}
