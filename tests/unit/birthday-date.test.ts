import { describe, expect, it } from "vitest";
import { birthdayKey, birthDate, formatBirthDate, maskBirthDateInput, observedBirthdays, parseBirthDateInput } from "@/lib/birthday";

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
  it("formata e recupera datas completas, parciais e vazias no campo único", () => {
    for (const date of [{ day: 9, month: 4, year: null }, { day: 29, month: 2, year: 2000 }, null]) {
      expect(parseBirthDateInput(formatBirthDate(date))).toMatchObject({ success: true, data: date });
    }
    expect(maskBirthDateInput("0904")).toBe("09/04");
    expect(maskBirthDateInput("09041998")).toBe("09/04/1998");
    expect(maskBirthDateInput("1998-04-09")).toBe("09/04/1998");
    for (const invalid of ["09/0", "09/04/19", "31/02", "29/02/2025", "texto"]) {
      expect(parseBirthDateInput(invalid).success).toBe(false);
    }
  });
  it("observa 29 de fevereiro em 28 apenas em ano comum",()=>{
    expect(observedBirthdays("2027-02-28")).toEqual([228,229]);
    expect(observedBirthdays("2028-02-28")).toEqual([228]);
    expect(observedBirthdays("2028-02-29")).toEqual([229]);
  });
});
