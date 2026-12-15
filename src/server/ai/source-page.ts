import { lookupPublico } from "@/server/inbox/descarga-remota";
import { get } from "node:https";
export async function readPage(address: string) {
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
              .replace(/<[^>]+>/g, " ")
              .replace(/&amp;/g, "&")
              .replace(/&nbsp;/g, " ")
              .replace(/\s+/g, " ")
              .trim(),
          ),
        );
      },
    ).on("error", reject);
  });
}
