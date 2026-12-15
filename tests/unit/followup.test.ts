import { describe, expect, it } from "vitest";
import { followupGuard, inFollowupHours } from "@/server/followup/service";
import { followupInput, stepSchema } from "@/lib/followup";

const conversation: NonNullable<Parameters<typeof followupGuard>[0]> = {
  id:"conversation",channel:"whatsapp",contact_id:"contact",connection:"whatsapp:account",
  moduleAvailable:true,archived:false,handoff_at:null,ai_enabled:true,enabled:true,consent:true,optedOut:false,
  assignee_id:"member",member_id:"member",lead_id:"lead",leadStage:"open",anchor:"out-1",direction:"out",
  inbound:null,inboundChanged:false,connectionChanged:false,stageChanged:false,ended:false,ownerChanged:false,
};

describe("Follow-up",()=>{
  it("stops if the customer replies or the context changes",()=>{
    expect(followupGuard({...conversation,inboundChanged:true},"out-1",true)).toMatch(/voltou/);
    expect(followupGuard({...conversation,stageChanged:true},"out-1",true)).toMatch(/etapa/);
    expect(followupGuard({...conversation,ownerChanged:true},"out-1",true)).toMatch(/responsável/);
    expect(followupGuard({...conversation,anchor:"out-2"},"out-1",true)).toMatch(/histórico/);
  });
  it("requires active AI, permission and no human control for automatic sending",()=>{
    expect(followupGuard(conversation,"out-1",true)).toBeNull();
    for (const override of [{consent:false},{enabled:false},{ai_enabled:false},{handoff_at:new Date()}]) {
      expect(followupGuard({...conversation,...override},"out-1",true)).toBeTruthy();
      expect(followupGuard({...conversation,...override},"out-1")).toBeNull();
    }
    expect(followupGuard({...conversation,optedOut:true},"out-1")).toMatch(/não permite/);
  });
  it("interrompe a sequência por etapa se houver intervenção humana ou do Supervisor",()=>{
    for(const intervention of [{handoff_at:new Date()},{supervisorPause:true}]){
      expect(followupGuard({...conversation,stageRule:true,...intervention},"out-1")).toMatch(/intervenção/);
    }
    expect(followupGuard({...conversation,contactPaused:true},"out-1",true)).toBeTruthy();
    expect(followupGuard({...conversation,stageRule:true,ended:true},"out-1")).toMatch(/etapa/);
  });
  it("observes the configured split working hours and closed days",()=>{
    const hours={timezone:"America/Sao_Paulo",weeklyHours:{mon:[{start:"09:00",end:"12:00"},{start:"13:30",end:"18:00"}]}};
    expect(inFollowupHours(new Date("2026-12-07T12:00:00Z"),hours)).toBe(true);
    expect(inFollowupHours(new Date("2026-12-07T15:00:00Z"),hours)).toBe(false);
    expect(inFollowupHours(new Date("2026-12-07T16:29:00Z"),hours)).toBe(false);
    expect(inFollowupHours(new Date("2026-12-07T16:30:00Z"),hours)).toBe(true);
    expect(inFollowupHours(new Date("2026-12-08T16:30:00Z"),hours)).toBe(false);
  });
  it("requires a nonempty configured message for a fixed automatic return",()=>{
    expect(stepSchema.safeParse({mode:"message",hours:24,message:"   "}).success).toBe(false);
    expect(stepSchema.safeParse({mode:"message",hours:24,message:"Olá!"}).success).toBe(true);
    expect(stepSchema.safeParse({mode:"automatic",hours:24}).success).toBe(true);
  });
  it("accepts three distinct modes with bounded delays",()=>{
    const data={op:"create",conversation:"abc",title:"Proposta",steps:[
      {mode:"review",hours:24},{mode:"automatic",hours:48},{mode:"manual",hours:72},
    ]};
    expect(followupInput.safeParse(data).success).toBe(true);
    expect(followupInput.safeParse({...data,steps:[...data.steps,data.steps[0]]}).success).toBe(false);
    expect(followupInput.safeParse({...data,steps:[{mode:"automatic",hours:0}]}).success).toBe(false);
  });
});
