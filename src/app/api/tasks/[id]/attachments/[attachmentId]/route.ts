import { checkTaskId, taskRoute } from "@/server/tasks/http";
import { readTaskFile, removeTaskFile } from "@/server/tasks/service";

type FileParams = { params: Promise<{ id: string; attachmentId: string }> };

export const DELETE = taskRoute(async (s, _req, { params }: FileParams) => {
  const { id, attachmentId } = await params;
  await removeTaskFile(s, checkTaskId(id), checkTaskId(attachmentId));
  return new Response(null, { status: 204 });
});

export const GET = taskRoute(
  async (
    s,
    _req,
    { params }: FileParams,
  ) => {
    const { id, attachmentId } = await params;
    const file = await readTaskFile(
      s,
      checkTaskId(id),
      checkTaskId(attachmentId),
    );
    return new Response(new Uint8Array(file.content), {
      headers: {
        "Content-Type": file.mime,
        "Content-Length": String(file.content.length),
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition":
          "attachment; filename*=UTF-8''" +
          encodeURIComponent(file.name).replace(
            /['()*]/g,
            (c) => "%" + c.charCodeAt(0).toString(16),
          ),
      },
    });
  },
);
