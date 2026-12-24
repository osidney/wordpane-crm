import { z } from "zod";
import { contactProfileSchema } from "@/lib/contact-profile";
import { fieldText, formKey as keyOf, profileFormFields, type FormMapping } from "@/lib/form-mapping";

export class FormError extends Error {
  constructor(readonly status:number, message:string) { super(message); }
}

const record = (v:unknown): Record<string,unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : {};
function collectFormEntries(entries: Iterable<[string, unknown]>) {
  const data: Record<string, unknown> = Object.create(null);
  for (const [key, value] of entries) {
    if (typeof value !== "string") continue;
    const previous = data[key];
    data[key] = previous === undefined ? value : Array.isArray(previous) ? [...previous, value] : [previous, value];
  }
  return data;
}
export async function readSubmission(req:Request, mapping: FormMapping) {
  const type=req.headers.get("content-type")?.toLowerCase() ?? "";
  const reader=req.body?.getReader();
  if (!reader) throw new FormError(422,"Envie os dados do formulário.");
  let size=0;
  const chunks:Uint8Array[]=[];
  for (;;) {
    const {done,value}=await reader.read();
    if(done) break;
    size+=value.length;
    if(size>65536) {await reader.cancel();throw new FormError(413,"O formulário excedeu 64 KB.");}
    chunks.push(value);
  }
  const buffer=Buffer.concat(chunks);
  let data:Record<string,unknown>;
  if(type.includes("application/json")) data=record(JSON.parse(buffer.toString("utf8")));
  else if(type.includes("application/x-www-form-urlencoded")) data=collectFormEntries(new URLSearchParams(buffer.toString("utf8")));
  else if(type.includes("multipart/form-data")) data=collectFormEntries(await new Response(buffer,{headers:{"Content-Type":req.headers.get("content-type")!}}).formData());
  else throw new FormError(415,"Envie JSON ou dados de formulário.");
  const fields=new Map<string,string>();
  function add(key:string,value:unknown) {
    const scalar = Array.isArray(value) ? value.at(-1) : value;
    if (typeof scalar === "string" || typeof scalar === "number") fields.set(keyOf(key), String(scalar).trim());
  }
  // Elementor can serialize its detailed fields and metadata as objects or PHP-style keys.
  for(const [key,value] of Object.entries(data)) {
    const match=/^(?:fields|meta)\[([^\]]+)\](?:\[(value|title|raw_value)\])?$/.exec(key);
    if(match && match[2]!=="title") add(match[1]!,value); else add(key,value);
  }
  for(const group of [record(data.fields),record(data.meta)]) {
    for(const [key,v] of Object.entries(group)) {
      const obj=record(v),value=obj.value ?? v;
      add(key,value);
      if(typeof obj.title==="string") add(obj.title,value);
    }
  }
  for(const [key,title] of Object.entries(data)) {
    const match=/^fields\[([^\]]+)\]\[title\]$/.exec(key);
    if(match && typeof title==="string") add(title,data["fields["+match[1]+"][value]"]);
  }
  const mappedValue = (path: string) => {
    const value = Object.hasOwn(data,path) ? data[path] : path.split(".").reduce<unknown>((obj,key) => {
      const part=record(obj);
      return Object.hasOwn(part,key) ? part[key] : undefined;
    },data);
    return record(value).value ?? value ?? fields.get(keyOf(path));
  };
  for (const [field, path] of Object.entries(mapping)) {
    if (typeof path === "string") add("mapped" + field, mappedValue(path));
  }
  const get=(...keys:string[])=>keys.map(k=>fields.get(keyOf(k))).find(Boolean) ?? "";
  const parsed=z.object({
    name:z.string().min(1).max(180),email:z.union([z.email().max(254),z.literal("")]),
    phone:z.union([z.string().regex(/^\d{7,15}$/),z.literal("")]),service:z.string().max(250),
    page:z.union([z.url({protocol:/^https?$/}).max(2048),z.literal("")]),message:z.string().max(3000),
    submission:z.string().max(200),
  }).safeParse({name:get("mappedname","nome","nome completo","name","full name"),email:get("mappedemail","email").toLowerCase(),
    phone:get("mappedphone","telefone","celular","whatsapp","phone","tel").replace(/[\s()+.\-]/g,""),
    service:get("mappedservice","serviço","serviço de interesse","interesse","service"),page:get("mappedpage","pagina","url de origem","page_url","source_url","url da página","referer"),
    message:get("mappedmessage","mensagem","message","comentario"),submission:req.headers.get("idempotency-key") ?? get("mappedsubmission","submission_id","event_id")});
  if(!parsed.success || (!parsed.data.email && !parsed.data.phone))
    throw new FormError(422,"Informe nome e e-mail ou telefone válidos. Confira também os campos opcionais e a URL da página.");
  const params=parsed.data.page ? new URL(parsed.data.page).searchParams : null;
  const origin:Record<string,string>={};
  for(const field of ["gclid","gbraid","wbraid","ttclid","msclkid","li_fat_id","twclid","epik","oppref","fbclid","fbc","utm_source","utm_medium","utm_campaign","utm_content","utm_term","ad_group_id","audience_name"]){
    const value=get("mapped"+field,field) || params?.get(field);
    if(value && value.length<=512) origin[field]=value;
  }
  if(parsed.data.page)origin.page=parsed.data.page.split(/[?#]/)[0]!;
  if(origin.fbclid && !origin.fbc)origin.fbc="fb.1."+Date.now()+"."+origin.fbclid;
  const profileInput = Object.fromEntries(profileFormFields.map(key => [key, get("mapped" + key)]));
  const document = profileInput.cpfCnpj?.replace(/\D/g, "") ?? "";
  const profile = contactProfileSchema.safeParse({
    ...profileInput,
    email: parsed.data.email,
    kind: document.length === 14 ? "company" : "person",
  });
  if (!profile.success)
    throw new FormError(422, "Confira os dados do cadastro, como CPF, CNPJ, site e endereço.");
  const extras = Object.fromEntries((mapping.custom ?? []).flatMap(field => {
    const value = fieldText(mappedValue(field.path));
    if (value && value.length > 3000)
      throw new FormError(422, "O campo “" + field.label + "” excedeu 3.000 caracteres.");
    return value ? [[field.label, value]] : [];
  }));
  return { ...parsed.data, origin, profile: profile.data, extras };
}
