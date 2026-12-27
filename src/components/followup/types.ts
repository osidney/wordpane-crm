import type { FollowupStep } from "@/lib/followup";

export type FollowupStage={id:string;name:string;color?:string|null;funnel:string;funnelId:string};
export type FollowupRule={segment_id?:string;label_id?:string;id:string;stage_id:string;name:string;steps:FollowupStep[];active:boolean};
