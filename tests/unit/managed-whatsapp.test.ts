import { randomBytes, createCipheriv, hkdfSync, randomUUID, createHmac } from "node:crypto";
import { expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { POST } from "@/app/api/platform/whatsapp/route";
import { configureUaz, listUazAccounts, removeUaz, uazCredentials } from "@/server/uazapi/settings";

it.skipIf(process.env.MANAGED_WHATSAPP_QA!=="1")("vincula o canal uma vez, preserva a seleção e rejeita replay e outra instalação", async()=>{
  if(new URL(process.env.DATABASE_URL!).hostname!=="127.0.0.1") throw Error();
  vi.stubEnv("UAZAPI_ENABLED","true");
  const db=getDb(), org=randomUUID(), connectionId=randomUUID(), token="fake-whatsapp-token";
  const secret=Buffer.from(process.env.ENCRYPTION_KEY!,"base64");
  const key=(purpose:string,master=secret)=>Buffer.from(hkdfSync("sha256",master,"wordpane/whatsapp/v1",purpose,32));
  let issued=Date.now()-1000;
  function pack(action:string,instanceId="i1",master=secret) {
    const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key("request",master),iv);
    const data=Buffer.concat([cipher.update(JSON.stringify({issued:++issued,action,connectionId,instanceId,token,baseUrl:"https://mock.uazapi.com"})),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),data]).toString("base64url");
  }
  const send=(body:string)=>POST(new Request("https://crm.test/api/platform/whatsapp",{method:"POST",body,headers:{"content-length":String(body.length)}}));
  let hook:Record<string,unknown>|undefined, writes=0;
  vi.stubGlobal("fetch",async(url:string,init:RequestInit)=>{
    if(url==="https://mock.uazapi.com/instance/status") return Response.json({instance:{id:"i1",status:"connected"}});
    if(url!=="https://mock.uazapi.com/webhook") throw Error();
    if(init.body){writes++;hook={...JSON.parse(String(init.body)),id:"hook"};}
    return Response.json(hook?[hook]:[]);
  });
  try {
    expect((await send(pack("sync","i1",randomBytes(32)))).status).toBe(403);
    expect((await (await send(pack("sync"))).json()).status).toBe("setup");
    await db.insert(schema.organization).values({id:org,slug:org,name:"Teste"});
    await configureUaz(org,"https://mock.uazapi.com",token,"selective");
    const body=pack("sync");
    expect(await (await send(body)).json()).toEqual({status:"connected",proof:createHmac("sha256",key("response")).update(body+".connected").digest("base64url")});
    expect((await (await send(body)).json()).status).toBe("conflict");
    expect((await (await send(pack("sync","another"))).json()).status).toBe("conflict");
    expect(writes).toBe(1);
    await expect(removeUaz(org)).rejects.toThrow();
    await send(pack("suspend"));
    expect(await uazCredentials(org)).toBeNull();
    hook=undefined;
    await send(pack("sync"));
    expect(writes).toBe(2);
    expect(await listUazAccounts(org)).toMatchObject([{managed:true,connected:true,mode:"selective"}]);
  } finally {
    await db.delete(schema.organization).where(eq(schema.organization.id,org));
    vi.unstubAllGlobals();vi.unstubAllEnvs();
  }
});
