import { describe, expect, it } from "vitest";
import { birthdayKey,birthDate,observedBirthdays } from "@/lib/birthday";

describe("data de nascimento",()=>{
  it("aceita dia e mês válidos sem obrigar a informar o ano",()=>{
    const result=birthDate.parse({day:29,month:2,year:null});
    expect(birthdayKey({kind:"person",birthDate:result})).toBe(229);
    expect(birthdayKey({kind:"company",birthDate:result})).toBeNull();
  });
  it("rejeita datas impossíveis, ano incompatível e datas futuras",()=>{
    for(const value of [{day:31,month:4,year:null},{day:29,month:2,year:2025},{day:1,month:1,year:2999}])
      expect(birthDate.safeParse(value).success).toBe(false);
  });
  it("observa 29 de fevereiro em 28 apenas em ano comum",()=>{
    expect(observedBirthdays("2027-02-28")).toEqual([228,229]);
    expect(observedBirthdays("2028-02-28")).toEqual([228]);
    expect(observedBirthdays("2028-02-29")).toEqual([229]);
  });
});
