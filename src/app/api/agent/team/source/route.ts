import { withAuth, apiError } from "@/lib/api";
import { lookupPublico } from "@/server/inbox/descarga-remota";
import { get } from "node:https";
import { documentText } from "@/server/ai/team-media";
import { checkRateLimit } from "@/lib/rate-limit";

async function readPage(address: string) {
  const url = new URL(address);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname)
  )
    throw Error();
  return new Promise<string>((resolve, reject) => {
    get(
      url,
      {
        lookup: lookupPublico,
        agent: false,
        signal: AbortSignal.timeout(8000),
      },
      (res) => {
        if (
          res.statusCode !== 200 ||
          !/^text\/(plain|html)\b/i.test(res.headers["content-type"] ?? "")
        ) {
          res.destroy();
          reject(Error());
          return;
        }
        let page = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          page += chunk;
          if (page.length > 1000000) res.destroy(Error());
        });
        res.on("error", reject);
        res.on("end", () =>
          resolve(
            page
              .replace(/<(script|style|nav)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
              .replace(/<[^>]+>/g, " "),
          ),
        );
      },
    ).on("error", reject);
  });
}
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Apenas o proprietário pode importar fontes.",
    );
  if (
    !checkRateLimit("agent-source:" + s.organizationId, {
      max: 10,
      windowMs: 60000,
    }).allowed
  )
    return apiError(429, "rate", "Aguarde um minuto.");
  try {
    const kind = new URL(req.url).searchParams.get("kind");
    const size = Number(req.headers.get("content-length"));
    if (!size || size > 5000000) throw Error();
    const data = Buffer.from(await req.arrayBuffer());
    if (data.length !== size) throw Error();
    let text = "";
    if (kind === "site") text = await readPage(data.toString());
    else text = await documentText(kind, data);
    text = text
      .replace(/&amp;/g, "&")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text || text.includes("\0")) throw Error();
    return Response.json({
      body: text.slice(0, 30000),
      truncated: text.length > 30000,
    });
  } catch {
    return apiError(
      422,
      "source",
      "Confira a página HTTPS pública ou envie um PDF com texto, DOCX ou TXT de até 5 MB.",
    );
  }
});
