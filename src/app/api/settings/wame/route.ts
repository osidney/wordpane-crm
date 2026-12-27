import { wameHandler } from "@/server/wame/api";

export const dynamic = "force-dynamic";
export const GET = wameHandler("list");
export const POST = wameHandler("add");
export const PATCH = wameHandler("select");
export const DELETE = wameHandler("remove");
