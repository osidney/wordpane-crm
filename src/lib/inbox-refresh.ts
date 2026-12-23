import { unaALaVez } from "./lista-compartida";
import type { CareDirectory } from "./inbox-care";

export const maxChanged = 40;
export const validChatId = (id:unknown):id is string =>
  typeof id==="string" && /^[a-zA-Z0-9_-]{1,96}$/.test(id);

export function changedId(row:unknown) {
  return row && typeof row==="object" && "id" in row && validChatId(row.id) ? row.id : undefined;
}

// Collect both events for a message. A reconnect supersedes all queued IDs.
export function inboxRefresh<T>(read:(ids?:string[])=>Promise<T>) {
  const pending=new Set<string>();
  let all=false;
  const run=unaALaVez(()=>{
    const ids=all ? undefined : [...pending];
    pending.clear();
    all=false;
    return read(ids);
  },180);
  return (id?:string)=>{
    if(!validChatId(id)) all=true;
    else if(!all) pending.add(id);
    if(pending.size>maxChanged) all=true;
    return run();
  };
}

export function mergeRows<T extends {id:string;lastMessageAt?:string|null}>(rows:T[],ids:string[],fresh:T[]) {
  const changed=new Set(ids);
  // A missing row may have been archived, removed or reassigned to another team.
  const next=rows.filter(row=>!changed.has(row.id));
  const time=(item:T)=>item.lastMessageAt ? Date.parse(item.lastMessageAt) : 0;
  for(const item of fresh){
    if(!changed.delete(item.id)) continue;
    const stamp=time(item);
    const index=next.findIndex(row=>time(row)<stamp);
    if(index<0)next.push(item);
    else next.splice(index,0,item);
  }
  return next;
}

export function mergeCare(prev:CareDirectory,ids:string[],fresh:CareDirectory):CareDirectory{
  const turns={...prev.turns}, transfers={...prev.transfers};
  for(const id of ids){delete turns[id];delete transfers[id];}
  return {agents:{...prev.agents,...fresh.agents},turns:{...turns,...fresh.turns},
    transfers:{...transfers,...fresh.transfers}};
}
