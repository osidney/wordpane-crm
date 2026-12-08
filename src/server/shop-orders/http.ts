import { resolve4 } from "node:dns/promises";
import { request } from "node:https";
import { publicAddress } from "@/server/clientfence/api";

export class ShopSyncError extends Error {}

export async function shopJson(url: URL, headers: Record<string,string>, method = "GET", body?: string): Promise<unknown> {
  const signal = AbortSignal.timeout(12000);
  const [ip] = await resolve4(url.hostname).catch(() => []);
  if (!ip || !publicAddress(ip)) throw new ShopSyncError("Domínio da loja indisponível ou endereço inválido.");
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: ip, servername: url.hostname, agent: false, signal,
      path: url.pathname + url.search, method,
      headers: {...headers, Host: url.host, Accept: "application/json"},
    }, res => {
      if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        reject(new ShopSyncError("A plataforma retornou HTTP " + res.statusCode + ". Confira as credenciais e permissões da loja."));
        return;
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      res.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > 5_000_000) req.destroy();
        else chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("aborted", () => reject(new ShopSyncError("A plataforma interrompeu a consulta.")));
      res.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString())); }
        catch { reject(new ShopSyncError("A plataforma retornou dados inválidos.")); }
      });
    });
    req.on("error", () => reject(new ShopSyncError("A comunicação com a loja falhou.")));
    req.end(body);
  });
}
