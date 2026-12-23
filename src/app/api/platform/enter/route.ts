import { getAuth } from "@/lib/auth";

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== "null" && Number(req.headers.get("content-length")) <= 256 &&
      req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    const ticket = new URLSearchParams(await req.text()).get("ticket");
    if (ticket && /^[\w-]{43}$/.test(ticket)) {
      try {
        const response = await getAuth().api.consumePlatformTicket({
          body:{ticket,origin}, asResponse:true,
          headers: new Headers({"user-agent":req.headers.get("user-agent") ?? ""}),
        });
        const cookies = response.headers.getSetCookie();
        if (response.ok && cookies.length) {
          const headers = new Headers({location:"/","cache-control":"no-store"});
          for (const cookie of cookies) headers.append("set-cookie",cookie);
          return new Response(null,{status:303,headers});
        }
      } catch { /* No token or session details in the response. */ }
    }
  }
  return new Response("Acesso inválido ou expirado. Volte à área de clientes e clique em Entrar no CRM novamente.",{
    status:403,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"},
  });
}
