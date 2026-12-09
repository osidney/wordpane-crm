import type { FollowupInput } from "@/lib/followup";

export async function followupCommand(body: FollowupInput) {
  const response=await fetch("/api/follow-up",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  if (!response.ok) {
    const error=await response.json().catch(()=>null);
    throw new Error(error?.error?.message ?? "Não foi possível salvar o follow-up.");
  }
}
