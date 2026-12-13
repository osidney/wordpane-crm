import {lookupWebhook,receive} from "@/server/forms/receive"
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
 const hook=await lookupWebhook(req,(await params).token)
 return hook instanceof Response?hook:receive(req,hook)
}
