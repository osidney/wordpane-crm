import { authorizedInstallation, operation, returnToInstallation, serveOperation } from "@/server/agenda/google-managed";
export const dynamic = "force-dynamic";
export async function POST(req:Request) {
  try {
    const {site,operation:input} = await req.json();
    const auth = req.headers.get("authorization") || "";
    if (!auth.startsWith("Bearer ") || !authorizedInstallation(site,auth.slice(7)))
      return Response.json({error:"Instalação não autorizada."},{status:403});
    const op = operation.safeParse(input);
    if (!op.success) return Response.json({error:"Solicitação inválida."},{status:400});
    const result = await serveOperation(site,op.data);
    result.headers.set("Cache-Control","no-store");
    return result;
  } catch { return Response.json({error:"Não foi possível concluir a solicitação."},{status:400}); }
}
export function GET(req:Request) {
  try {
    const params = new URL(req.url).searchParams;
    const target = returnToInstallation(params.get("state") || "");
    target.url.searchParams.set("state",target.state);
    const code = params.get("code");
    if (code) target.url.searchParams.set("code",code);
    return new Response(null,{status:303,headers:{Location:target.url.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  } catch { return new Response("Autorização inválida ou expirada. Inicie a conexão novamente pelo CRM.",{status:400}); }
}
