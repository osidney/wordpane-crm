import sharp from "sharp";
import {expect,it,vi} from "vitest";
import {mergeRows,mergeCare,inboxRefresh} from "@/lib/inbox-refresh";
import {thumbnail,reduceImage} from "@/server/whatsapp/thumbnail";

it("gera WebP menor uma vez por arquivo e preserva as proporções",async()=>{
  const image=await sharp({create:{width:2000,height:1000,channels:3,background:"orange"}}).png().toBuffer();
  const read=vi.fn(async()=>image);
  const [a,b]=await Promise.all([thumbnail("org-a/file",read),thumbnail("org-a/file",read)]);
  expect(a).toBe(b);
  expect(await thumbnail("org-a/file",read)).toBe(a);
  expect(read).toHaveBeenCalledTimes(1);
  expect(a!.length).toBeLessThan(image.length);
  expect(await sharp(a!).metadata()).toMatchObject({format:"webp",width:576,height:288});
  await thumbnail("org-b/file",read);
  expect(read).toHaveBeenCalledTimes(2);
  expect(await reduceImage(Buffer.from("<svg/>"))).toBeNull();
  expect(await thumbnail("bad",async()=>Buffer.from([255,216,1]))).toBeNull();
});
it("agrupa eventos consecutivos e força sincronização total na reconexão",async()=>{
  const read=vi.fn(async(ids?:string[])=>ids);
  const request=inboxRefresh(read);
  await Promise.all([request("cv_1"),request("cv_1"),request("cv_2")]);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith(["cv_1","cv_2"]);
  await Promise.all([request("cv_1"),request()]);
  expect(read).toHaveBeenLastCalledWith(undefined);
});
it("preserva as linhas inalteradas, adiciona, reordena e descarta as que saíram do escopo",()=>{
  const stay={id:"a",lastMessageAt:"2026-01-03"};
  const next=mergeRows([stay,{id:"b",lastMessageAt:null},{id:"c"}],["b","c","d"],
    [{id:"b",lastMessageAt:"2026-01-04"},{id:"d",lastMessageAt:"2026-01-01"}]);
  expect(next.map(row=>row.id)).toEqual(["b","a","d"]);
  expect(next[1]).toBe(stay);
  expect(mergeCare({agents:{},turns:{},transfers:{a:[],c:[]}},["c"],{agents:{},turns:{}}).transfers).toEqual({a:[]});
});
