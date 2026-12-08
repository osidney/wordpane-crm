import { z } from "zod";
import { getSql } from "@/lib/db";
import type { NativeCatalogProduct } from "@/lib/uazapi-catalog";
import { UazapiError, uazRequest, type UazapiAccess } from "./client";

export const httpsImage = z.url({ protocol: /^https$/ }).max(2048);
const media = z.object({
  images:z.array(z.object({ original_image_url:z.string().optional(),request_image_url:z.string().optional() })).optional(),
  videos:z.array(z.object({ original_video_url:z.string().optional() })).optional(),
});
const productSchema = z.object({
  id:z.string().min(1).max(200), name:z.string().min(1),
  retailer_id:z.string().optional(), description:z.string().optional(), price:z.string().optional(),
  currency:z.string().optional(), media:media.optional(), is_hidden:z.boolean().optional(),
  is_sanctioned:z.boolean().optional(), status_info:z.object({status:z.string().optional()}).optional(),
  url:z.string().optional(), sale_price:z.object({price:z.string()}).nullable().optional(),
  compliance_category:z.string().optional(), compliance_info:z.record(z.string(),z.unknown()).optional(),
});
type RemoteProduct = z.infer<typeof productSchema>;
const responseProduct = z.object({response:productSchema});
const responseList = z.object({response:z.object({ products:z.array(productSchema),next:z.string().max(4096).nullish() })});
const statusSchema = z.object({
  instance:z.object({ id:z.string(),owner:z.string().optional(),status:z.string().optional(),isBusiness:z.boolean().optional() }),
  status:z.object({ connected:z.boolean().optional(),jid:z.unknown().optional() }).optional(),
});

function whatsappJid(value: unknown): string | undefined {
  if (typeof value === "string") {
    const number = /^(\d{7,15})(?::\d+)?(?:@s\.whatsapp\.net)?$/.exec(value)?.[1];
    return number ? number+"@s.whatsapp.net" : undefined;
  }
  if (!value || typeof value !== "object") return undefined;
  const jid = value as Record<string,unknown>;
  const server = jid.Server ?? jid.server;
  return server === "s.whatsapp.net" || server === undefined ? whatsappJid(jid.User ?? jid.user) : undefined;
}

async function catalogIdentity(access: UazapiAccess) {
  const live = statusSchema.safeParse(await uazRequest(access,"/instance/status",undefined,128*1024,8000));
  if (!live.success || live.data.instance.id !== access.instanceId)
    throw new UazapiError(502,"A Uazapi não confirmou a identidade da conexão.");
  const { instance,status } = live.data;
  if (!(status?.connected ?? instance.status === "connected"))
    throw new UazapiError(409,"Conecte o WhatsApp Business para acessar seu catálogo.");
  if (instance.isBusiness === false)
    throw new UazapiError(422,"O catálogo exige uma conta WhatsApp Business.");
  const jid = whatsappJid(status?.jid) ?? whatsappJid(instance.owner);
  if (!jid) throw new UazapiError(422,"A instância não informou o número do WhatsApp Business.");
  return jid;
}

function publicProduct(row: RemoteProduct): NativeCatalogProduct {
  const amount = row.sale_price?.price || row.price || "";
  const status = row.status_info?.status;
  const imageUrl = row.media?.images?.flatMap(image => [image.original_image_url,image.request_image_url])
    .find(url => httpsImage.safeParse(url).success) ?? "";
  const price = /^\d{1,13}$/.test(amount) && /^[A-Z]{3}$/.test(row.currency ?? "")
    ? new Intl.NumberFormat("pt-BR",{style:"currency",currency:row.currency}).format(Number(amount)/1000) : "";
  return { id:row.id,name:row.name,description:row.description ?? "",imageUrl,priceLabel:price,
    sku:row.retailer_id,hidden:row.is_hidden === true,restricted:row.is_sanctioned === true || /reject|pending|deny|disapprov/i.test(status ?? ""),status };
}

async function page(access: UazapiAccess,jid: string, cursor?: string) {
  const parsed = responseList.safeParse(await uazRequest(access,"/business/catalog/list",
    {jid,...(cursor ? {after:cursor} : {})},2*1024*1024,8000));
  if (!parsed.success) throw new UazapiError(502,"O servidor Uazapi retornou um catálogo em formato incompatível.");
  return parsed.data.response;
}

export async function readUazCatalog(access: UazapiAccess,cursor?: string) {
  const {products,next} = await page(access,await catalogIdentity(access),cursor);
  return { products:products.map(publicProduct),next };
}

export async function publishCatalogProduct(org:string,access:UazapiAccess,input:{ productId:string; imageUrl:string; source:"proposals"|"food" }) {
  const jid = await catalogIdentity(access);
  const sku = "wordpane-"+(input.source==="food" ? "cardapio-" : "")+input.productId;
  const sql = getSql();
  return sql.begin(async tx => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify([org,access.instanceId,jid,sku])},0))`;
    type LocalProduct = {name:string;description:string;unitCents:number};
    const [local] = input.source === "food" ? await tx<LocalProduct[]>`
      select name,description,price as "unitCents" from food_product
      where organization_id=${org} and id=${input.productId} and available`
      : await tx<LocalProduct[]>`
      select name,description,unit_cents as "unitCents" from proposal_product
      where organization_id=${org} and id=${input.productId} and archived_at is null`;
    if (!local) throw new UazapiError(404,"Produto não encontrado no catálogo do CRM.");
    let current:RemoteProduct|undefined;
    let cursor:string|undefined;
    for (let index=0;index<20;index++) {
      const result = await page(access,jid,cursor);
      current = result.products.find(item => item.retailer_id === sku);
      if (current || !result.next) break;
      if (cursor === result.next || index === 19)
        throw new UazapiError(409,"A consulta ficou incompleta. Nenhum produto foi publicado.");
      cursor = result.next;
    }
    if (current) {
      const result = responseProduct.safeParse(await uazRequest(access,"/business/catalog/info",{jid,id:current.id},1024*1024,8000));
      if (!result.success || result.data.response.id !== current.id)
        throw new UazapiError(502,"Não foi possível conferir os dados atuais do produto.");
      current = result.data.response;
    }
    const payload = {
      ...(current ? { id:current.id, url:current.url, sale_price:local.unitCents>0 ? current.sale_price?.price : undefined,
        video_urls:current.media?.videos?.flatMap(video => video.original_video_url ? [video.original_video_url] : []),
        compliance_category:current.compliance_category,compliance_info:current.compliance_info,is_hidden:current.is_hidden } : {}),
      name:local.name,description:local.description,retailer_id:sku,
      ...(local.unitCents>0 ? {price:String(local.unitCents*10),currency:"BRL"} : {}),
      image_url:input.imageUrl,
    };
    const result = responseProduct.safeParse(await uazRequest(access,"/business/catalog/save",payload,1024*1024,18000));
    if (!result.success) throw new UazapiError(502,"A Uazapi não confirmou o produto. Confira o catálogo antes de repetir.");
    return {product:publicProduct(result.data.response),updated:!!current};
  });
}
