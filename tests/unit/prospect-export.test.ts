import { crc32, inflateRawSync } from "node:zlib";
import { describe, it, expect } from "vitest";
import { parseCsv } from "@/lib/contact-import";
import { csvTable, xlsxTable } from "@/server/prospecting/export-table";
import { exportInput, exportProspects } from "@/server/prospecting/export";

const id = "02501897-9420-4647-be15-93435bd5e034";
const records = [
  ["Nome","CNPJ","Site"],
  ['Gê "Bordados"; A&B <loja>',"00000000000000","=SOMA(A2)"],
  ["\t@x","-1","+5511991099999"],
  ["\u200B＝SOMA(A2)", "123", "  \r\n-1+5"],
];
describe("exportação de empresas",()=>{
  it("valida escolha entre seleção e lista",()=>{
    expect(exportInput.safeParse({format:"xlsx",ids:[id]}).success).toBe(true);
    expect(exportInput.safeParse({format:"csv",listId:id}).success).toBe(true);
    for (const invalid of [{},{ids:[]},{ids:Array(101).fill(id)},{listId:id,ids:[id]},{ids:["inválido"]},{listId:id,format:"html"}]) {
      expect(exportInput.safeParse({format:"csv",...invalid}).success).toBe(false);
    }
  });
  it("exige autorização de exportação antes de consultar o banco",async()=>{
    const session={organizationId:"org",userId:"user",role:"member"};
    await expect(exportProspects(session,{format:"xlsx",ids:[id]})).rejects.toMatchObject({status:403});
  });
  it("CSV com BOM UTF-8, aspas protegidas e neutralização de fórmulas",()=>{
    const csv = csvTable(records);
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
    expect(parseCsv(csv)).toEqual([
      records[0],
      [records[1]![0],records[1]![1],"'=SOMA(A2)"],
      ["'@x","'-1","'+5511991099999"],
      ["'＝SOMA(A2)","123","'-1+5"],
    ]);
  });
  it("cria um ZIP OOXML íntegro com células textuais sem fórmulas",()=>{
    const data = xlsxTable(records);
    expect(data.readUInt32LE(data.length-22)).toBe(0x06054b50);
    expect(data.readUInt16LE(data.length-12)).toBe(5);
    let offset = data.readUInt32LE(data.length-6);
    const files = new Map<string,string>();
    while (offset<data.length-22) {
      expect(data.readUInt32LE(offset)).toBe(0x02014b50);
      const filenameSize=data.readUInt16LE(offset+28);
      const path=data.toString("utf8",offset+46,offset+46+filenameSize);
      const local=data.readUInt32LE(offset+42);
      expect(data.readUInt32LE(local)).toBe(0x04034b50);
      const start=local+30+filenameSize;
      const body=inflateRawSync(data.subarray(start,start+data.readUInt32LE(offset+20)));
      expect(crc32(body)).toBe(data.readUInt32LE(offset+16));
      files.set(path,body.toString("utf8"));
      offset+=46+filenameSize;
    }
    expect(files.size).toBe(5);
    expect(files.get("_rels/.rels")).toContain('Target="xl/workbook.xml"');
    expect(files.get("xl/_rels/workbook.xml.rels")).toContain('Target="worksheets/sheet1.xml"');
    const sheet=files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('ref="A1:C4"');
    expect(sheet).toContain("A&amp;B &lt;loja&gt;");
    expect(sheet).toContain('>00000000000000</t>');
    expect(sheet).toContain('>=SOMA(A2)</t>');
    expect(sheet.match(/t="inlineStr"/g)).toHaveLength(12);
    expect(sheet).not.toMatch(/<f[ >]/);
  });
});
