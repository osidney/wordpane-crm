import { mismoOrigen } from "@/server/oauth/puerta";
import { markProposalOpened } from "@/server/proposals/service";

export async function POST(req: Request,{params}:{params:Promise<{token:string}>}) {
  if(!mismoOrigen(req)) return new Response(null,{status:403});
  await markProposalOpened((await params).token);
  return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});
}
