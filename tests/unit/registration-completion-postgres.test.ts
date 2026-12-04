import { afterAll, describe, expect, it, vi } from "vitest";
import { getDb, getSql, schema } from "@/lib/db";
import { emptyContactProfile } from "@/lib/contact-profile";
import { issueRegistration, processRegistration } from "@/server/contact-registration";
import { dispatchRegistrationConfirmations } from "@/server/registration-worker";
import { registrationCompletedAt } from "@/server/registration-completion";
import { subscribe } from "@/server/events/bus";
import { saveCredentials } from "@/server/whatsapp/credentials";

const address = new URL(process.env.DATABASE_URL || "http://localhost");
const enabled = process.env.REGISTRATION_POSTGRES_TEST === "1" && ["localhost","127.0.0.1"].includes(address.hostname) && address.pathname === "/qa_asaas_registration";
describe.runIf(enabled)("Conclusão do cadastro por link", () => {
  afterAll(async () => { await getSql().end(); vi.unstubAllGlobals(); });
  it("salva a ficha, publica uma nota privada e confirma uma única vez pela origem", async () => {
    const org=crypto.randomUUID(), id=crypto.randomUUID(), conversation=crypto.randomUUID();
    const db=getDb();
    await db.insert(schema.organization).values({id:org,name:"Cadastro teste",slug:org});
    await db.insert(schema.contact).values({id,organizationId:org,name:"Contato",phone:"5551998880000",waIdentity:"5551998880000"});
    await db.insert(schema.conversation).values({id:conversation,organizationId:org,contactId:id,lastInboundAt:new Date()});
    await saveCredentials({organizationId:org,wabaId:org,phoneNumberId:org,token:"fake",displayPhoneNumber:"+55 51 99900-0111"});
    const issued=await issueRegistration(org,id);
    expect(issued.conversationId).toBe(conversation);
    const token=new URL(issued.url).hash.slice(1);
    const submission={name:"",phone:"",profile:{...emptyContactProfile(),email:"cliente@example.test"}};
    const events:string[]=[];
    const stop=subscribe(org,event=>events.push(event.type));
    const results=await Promise.allSettled([processRegistration({token,submission}),processRegistration({token,submission})]);
    stop();
    expect(results.filter(r=>r.status==="fulfilled").map(r=>r.value)).toEqual([{saved:true,whatsappUrl:"https://wa.me/5551999000111"}]);
    expect(events.sort()).toEqual(["contact.registration.completed","note.new"]);
    expect(await registrationCompletedAt(org,id)).toBeTruthy();
    expect(await registrationCompletedAt("outro",id)).toBeNull();
    const sent=vi.fn(async (_url:string,init:RequestInit)=>{
      expect(JSON.parse(String(init.body)).to).toBe("5551998880000");
      return Response.json({messages:[{id:"mock-confirmation"}]});
    });
    vi.stubGlobal("fetch",sent);
    await Promise.all([dispatchRegistrationConfirmations(),dispatchRegistrationConfirmations()]);
    await dispatchRegistrationConfirmations();
    expect(sent).toHaveBeenCalledTimes(1);
    const [result]=await getSql()`select status from registration_completion where contact_id=${id}`;
    expect(result.status).toBe("sent");
  });
});
