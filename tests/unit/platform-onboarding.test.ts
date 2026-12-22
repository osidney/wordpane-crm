import { it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { validMetricsRequest, summarize } from "@/server/platform-onboarding";

it("isola instalações e recusa assinaturas expiradas",()=>{
  const secret="a".repeat(64), stamp=Date.now();
  const header=stamp+"."+createHmac("sha256",secret).update("wp:onboarding:v1:"+stamp).digest("hex");
  expect(validMetricsRequest(header,secret,stamp)).toBe(true);
  expect(validMetricsRequest(header,"b".repeat(64),stamp)).toBe(false);
  expect(validMetricsRequest(header,secret,stamp+30001)).toBe(false);
  expect(validMetricsRequest(null,secret)).toBe(false);
});
it("não inclui legado, duplicatas ou parâmetros na contagem de módulos",()=>{
  const row={status:"later",completed:["account"],total:2,last_step:"team",visited:["/contacts","/contacts","/inbox?key=secret"]};
  expect(summarize([row,{...row,status:"legacy"}])).toEqual({users:1,finished:0,postponed:1,percent:50,steps:{team:1},modules:{"/contacts":1}});
  expect(summarize([]).percent).toBeNull();
});
