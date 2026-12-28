import { crc32, deflateRawSync } from "node:zlib";

// A exportação é textual. CNPJs, DDDs, telefones e zeros à esquerda não viram números no Excel.
function clean(text:string) {
  return text.replace(/[\p{Cc}\p{Cf}\uFFFE\uFFFF]/gu, " ").trim();
}
function cell(text:string) {
  const escaped = clean(text).replaceAll('"','""');
  return '"' + (/^[=+@-]/u.test(escaped.normalize("NFKC")) ? "'" : "") + escaped + '"';
}
export function csvTable(rows:string[][]) {
  return "\uFEFF" + rows.map(row=>row.map(cell).join(";")).join("\r\n") + "\r\n";
}

// ZIP clássico com os arquivos internos fixos do pacote Office Open XML. Não aceita nomes externos.
function zip(files:Record<string,string>) {
  const body:Buffer[] = [];
  const index:Buffer[] = [];
  let offset=0;
  for (const [path,content] of Object.entries(files)) {
    const name = Buffer.from(path);
    const data = Buffer.from(content);
    const packed = deflateRawSync(data,{level:3});
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50,0);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(8,8); // deflate
    local.writeUInt16LE(33,12); // 1980-01-01
    local.writeUInt32LE(crc32(data),14);
    local.writeUInt32LE(packed.length,18);
    local.writeUInt32LE(data.length,22);
    local.writeUInt16LE(name.length,26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50,0);
    entry.writeUInt16LE(20,4);
    local.copy(entry,6,4);
    entry.writeUInt32LE(offset,42);
    body.push(local,name,packed);
    index.push(entry,name);
    offset+=local.length+name.length+packed.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(index.length/2,8);
  end.writeUInt16LE(index.length/2,10);
  end.writeUInt32LE(directory.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...body,directory,end]);
}

function xml(text:string) {
  return clean(text)
    .replace(/_x[0-9a-f]{4}_/gi,s=>"_x005F_"+s.slice(1))
    .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const excel = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
function relationships(kind:string,target:string) {
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="${rel}/${kind}" Target="${target}"/></Relationships>`;
}
export function xlsxTable(rows:string[][]) {
  const count = rows[0]?.length ?? 0;
  if (!count || count>26) throw new Error("Número inválido de colunas.");
  const letter = (i:number)=>String.fromCharCode(65+i);
  const range = "A1:"+letter(count-1)+rows.length;
  const body = rows.map((row,i)=>`<row r="${i+1}">`+row.map((value,j)=>
    `<c r="${letter(j)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`
  ).join("")+"</row>").join("");
  return zip({
    "[Content_Types].xml":`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    </Types>`,
    "_rels/.rels":relationships("officeDocument","xl/workbook.xml"),
    "xl/workbook.xml":`<workbook xmlns="${excel}" xmlns:r="${rel}">
      <sheets><sheet name="Prospecção" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`,
    "xl/_rels/workbook.xml.rels":relationships("worksheet","worksheets/sheet1.xml"),
    "xl/worksheets/sheet1.xml":`<worksheet xmlns="${excel}">
      <dimension ref="${range}"/>
      <sheetViews><sheetView workbookViewId="0">
        <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      </sheetView></sheetViews>
      <cols><col min="1" max="1" width="36" customWidth="1"/><col min="2" max="${count}" width="24" customWidth="1"/></cols>
      <sheetData>${body}</sheetData><autoFilter ref="${range}"/>
    </worksheet>`,
  });
}
