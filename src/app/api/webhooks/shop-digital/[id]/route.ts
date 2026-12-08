import { z } from "zod";
import { apiError } from "@/lib/api";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { authenticateDigitalWebhook, decodeDigitalEvent } from "@/server/shop-orders/digital/payload";
import { digitalConnection, ingestDigitalOrder } from "@/server/shop-orders/digital/service";

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  if(!z.uuid().safeParse(id).success) return apiError(404,"not_found","Webhook indisponível.");
  if(!checkRateLimit("digital-orders:"+clientIp(request.headers),{windowMs:60000,max:1000}).allowed)
    return apiError(429,"rate_limit","Aguarde antes de reenviar.");
  const connection=await digitalConnection(id);
  if(!connection) return apiError(404,"not_found","Webhook indisponível.");
  const reader=request.body?.getReader();
  if(!reader) return apiError(422,"invalid_body","Envie o evento da plataforma.");
  const chunks:Uint8Array[]=[];
  let size=0;
  for(;;) {
    const {done,value}=await reader.read();
    if(done) break;
    size+=value.length;
    if(size>131072) {
      await reader.cancel();
      return apiError(413,"payload_too_large","O evento excede 128 KB.");
    }
    chunks.push(value);
  }
  const raw=Buffer.concat(chunks);
  let payload:Record<string,unknown>;
  try {
    const parsed:unknown=JSON.parse(raw.toString("utf8"));
    if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)) throw new Error();
    payload=parsed as Record<string,unknown>;
  } catch {return apiError(422,"invalid_body","Envie um evento JSON válido.");}
  const {provider}=connection.row;
  if(!authenticateDigitalWebhook(provider,connection.secret,request,raw,payload))
    return apiError(401,"unauthorized","Não foi possível autenticar o webhook.");
  const event=decodeDigitalEvent(provider,payload,raw);
  if(!event) return Response.json({received:true,ignored:true});
  const result=await ingestDigitalOrder(connection.row,event);
  if(result==="inactive") return apiError(404,"not_found","Webhook indisponível.");
  return Response.json({received:true,duplicate:result==="duplicate"});
}
