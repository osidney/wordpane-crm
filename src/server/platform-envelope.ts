import {createCipheriv,createDecipheriv,randomBytes,hkdfSync} from "node:crypto";

function key(secret:string,purpose:string){
  if(!secret || secret.length<32) throw Error("Credencial indisponível");
  return Buffer.from(hkdfSync("sha256",secret,"wordpane/access/v1",purpose,32));
}
export function seal(secret:string,purpose:string,data:unknown){
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key(secret,purpose),iv);
  const body=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString("base64url");
}
export function openEnvelope(secret:string,purpose:string,body:string):unknown{
  const bytes=Buffer.from(body,"base64url");
  const dec=createDecipheriv("aes-256-gcm",key(secret,purpose),bytes.subarray(0,12));
  dec.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([dec.update(bytes.subarray(28)),dec.final()]).toString());
}
