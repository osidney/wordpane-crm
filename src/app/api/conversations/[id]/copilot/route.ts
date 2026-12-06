import { withAuth } from "@/lib/api";
import { conversationCopilot } from "@/server/inbox/copilot";

export const dynamic = "force-dynamic";
export const POST = withAuth(conversationCopilot);
