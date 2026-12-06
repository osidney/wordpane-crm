import { withAuth } from "@/lib/api";
import { POST as reorder } from "@/server/http/pipeline-reorder";

export const dynamic = "force-dynamic";

export const POST = withAuth(reorder);
