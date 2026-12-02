import { desc, eq } from "drizzle-orm";
import { getDb,schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { parseBody } from "@/lib/api";
import { reminderDefaults,reminderSettings } from "@/lib/billing-reminders";
import { billingRoute } from "@/server/asaas/access";
const {reminderRule:rule,reminderLog:log,asaasCharge:charge}=schema;
export const GET=billingRoute(async session=>{
  const org=session.organizationId,db=getDb();
  const [row]=await db.select().from(rule).where(scoped(rule.organizationId,org));
  const history=await db.select({id:charge.id,description:charge.description,phase:log.phase,status:log.status,at:log.createdAt})
    .from(log).innerJoin(charge,eq(charge.id,log.chargeId)).where(scoped(charge.organizationId,org)).orderBy(desc(log.createdAt)).limit(15);
  return Response.json({settings:row?.settings??reminderDefaults,history});
});
export const PUT=billingRoute(async(session,req:Request)=>{
  const input=await parseBody(req,reminderSettings);
  if(!input.ok)return input.response;
  await getDb().insert(rule).values({organizationId:session.organizationId,settings:input.data}).onConflictDoUpdate({
    target:rule.organizationId,set:{settings:input.data}});
  return Response.json({ok:true});
});
