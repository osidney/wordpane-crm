import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getAuth } from "@/lib/auth";
import { invitationDelivery } from "@/server/mail/team-links";
import { smtpEnabled } from "@/server/mail/smtp";
import { checkRateLimit } from "@/lib/rate-limit";
import { digestAccess } from "@/server/auth/platform-login";
import { openEnvelope,seal } from "@/server/platform-envelope";

const command=z.object({
  nonce:z.string().uuid(),issued:z.number().int(),action:z.enum(["status","reveal","reset","link","unlink","enter"]),
  subject:z.string().regex(/^[a-f0-9]{64}$/).nullable(),origin:z.string().url().max(300),
  account:z.string().email().optional(),automatic:z.boolean().optional(),relay:z.boolean().optional(),
});

export async function POST(req:Request){
  const secret=getEnv().BETTER_AUTH_SECRET;
  let data:z.infer<typeof command>;
  try{
    const length=Number(req.headers.get("content-length"));
    if (!length || length>4096) throw Error();
    data=command.parse(openEnvelope(secret,"request",await req.text()));
    if(Math.abs(Date.now()-data.issued)>60000 || new URL(data.origin).origin!==data.origin)throw Error();
  }catch{return new Response(null,{status:403});}
  const reply=(status:string,fields:object={})=>new Response(seal(secret,"reply:"+data.nonce,{status,...fields}),
    {headers:{"Cache-Control":"no-store"}});
  const sql=getSql();
  const {subject,action,origin}=data;
  if(!subject && action!=="status" && action!=="reset")return reply("denied");
  const orgs=await sql`select id from organization limit 2`;
  if(!orgs.length)return reply("setup");
  const org=orgs[0]?.id;
  if(!org || orgs.length!==1)return reply("support");
  const rows=await sql`select u.id,u.email,u.name,p.subject,p.origin,p.org as existing,
    (select max(created_at) from session where user_id=u.id) as last_login
    from member m join "user" u on u.id=m.user_id
    left join platform_access p on p.org=m.organization_id and p.owner=u.id and p.email=u.email
    where m.organization_id=${org} and m.role='owner' and not m.team_invitation_pending limit 2`;
  const owner=rows[0];
  if(!owner || rows.length!==1)return reply("support");
  const automatic=Boolean(subject && data.automatic && !owner.existing &&
    data.account?.toLowerCase()===owner.email.toLowerCase() && origin.startsWith("https://"));
  if(action==="status" || action==="reveal"){
    const [prefix,domain]=owner.email.split("@");
    return reply("ready",{email:action==="reveal"?owner.email:prefix.slice(0,1)+"•••@"+domain,
      automatic,name:owner.name,last:owner.last_login,linked:Boolean(subject && owner.subject===subject && owner.origin===origin),
      relay:subject === null,mail:await smtpEnabled(org)});
  }
  const nonce="platform-access:"+data.nonce;
  await sql`delete from verification where identifier='platform-access' and expires_at<now()`;
  const [newRequest]=await sql`insert into verification(id,identifier,value,expires_at)
    values(${nonce},'platform-access','used',now()+interval '3 minutes') on conflict do nothing returning id`;
  if(!newRequest)return reply("denied");
  if(action==="reset"){
    const localMail=await smtpEnabled(org);
    const relay=!localMail && subject===null && data.relay===true && origin.startsWith("https://");
    if(!localMail && !relay)return reply("mail");
    if(!checkRateLimit("password-reset-account:"+owner.email,{max:3,windowMs:900000}).allowed)return reply("limit");
    // O destino é o proprietário consultado nesta instalação, nunca um campo do painel.
    const platformRelay:{email:string;token?:string}|undefined=relay?{email:owner.email}:undefined;
    const delivery={org,userId:owner.id,delivered:false,recovery:true,platformRelay};
    await invitationDelivery.run(delivery,()=>getAuth().api.requestPasswordReset({body:{email:owner.email}}));
    if(platformRelay?.token)return reply("relay",{recipient:platformRelay.email,token:platformRelay.token});
    return reply(delivery.delivered?"sent":"mail");
  }
  if(action==="link" && data.account && subject && origin.startsWith("https://")){
    const pending=JSON.stringify({subject,origin,account:data.account,id:data.nonce});
    const [saved]=await sql`insert into platform_access(org,owner,email,pairing,pairing_until)
      values(${org},${owner.id},${owner.email},${pending},now()+interval '10 minutes')
      on conflict(org) do update set owner=excluded.owner,email=excluded.email,pairing=excluded.pairing,
        pairing_until=excluded.pairing_until,subject=null,origin=null,ticket=null,ticket_until=null,linked_at=null
      where platform_access.subject is null or platform_access.owner<>excluded.owner or platform_access.email<>excluded.email
      returning org`;
    return reply(saved?"pending":"denied");
  }
  if(action==="enter" && automatic){
    // A revoked or previously claimed installation always requires local approval.
    const [created]=await sql`insert into platform_access(org,owner,email,subject,origin,linked_at)
      values(${org},${owner.id},${owner.email},${subject},${origin},now())
      on conflict(org) do nothing returning org`;
    if(!created)return reply("denied");
    owner.subject=subject;
    owner.origin=origin;
  }
  if(!subject || subject!==owner.subject || origin!==owner.origin)return reply("denied");
  if(action==="unlink"){
    await sql`update platform_access set subject=null,origin=null,ticket=null,ticket_until=null,linked_at=null,pairing=null,pairing_until=null where org=${org} and subject=${subject} and origin=${origin}`;
    return reply("removed");
  }
  if(action==="enter"){
    const ticket=randomBytes(32).toString("base64url");
    const [ready]=await sql`update platform_access set ticket=${digestAccess(ticket)},ticket_until=now()+interval '45 seconds'
      where org=${org} and subject=${subject} and origin=${origin} and owner=${owner.id} and email=${owner.email} returning org`;
    if(ready)return reply("enter",{ticket});
  }
  return reply("denied");
}
