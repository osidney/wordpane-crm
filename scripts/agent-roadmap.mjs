import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const dir = "docs/agentes";
const states = ["Implementado", "Parcial", "Pendente", "Homologado"];
const codes = ["BAS", "FLX", "LAB", "SUP", "COM", "CON", "CUS"];
const safe = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const rows = [];
const cells = (line) =>
  line
    .split("|")
    .slice(1, -1)
    .map((t) => t.trim());
const read = (name) =>
  readFileSync(resolve(dir, name + ".md"), "utf8").split("\n");
const overview = read("README")
  .filter((l) => /^\| (1\.|Total)/.test(l))
  .map(cells);
assert.equal(overview.length, codes.length + 1);
for (const file of ["fluxos", "qualidade", "negocios"]) {
  for (const line of read(file)) {
    if (!/^\| [A-Z]+-\d+/.test(line)) continue;
    const [id, title, state, links, accept] = cells(line);
    const idx = codes.indexOf(id.split("-")[0]);
    assert(
      idx >= 0 &&
        states.includes(state) &&
        title &&
        links &&
        accept &&
        !rows.some((r) => r.id === id),
      line,
    );
    for (const hit of links.matchAll(/\]\(([^)]+)\)/g))
      assert(existsSync(resolve(dir, hit[1])), hit[1]);
    rows.push({ id, title, state, links, accept, idx });
  }
}
const labels = overview.map(
  ([v, n]) => v + " · " + n.replace(/\[(.*?)\]\(.*?\)/g, "$1"),
);
for (const [i, [v, , ...values]] of overview.entries()) {
  const subset = rows.filter((r) => i === codes.length || i === r.idx);
  assert.deepEqual(
    values.map(Number),
    states.map((s) => subset.filter((r) => r.state === s).length),
    v,
  );
}
const clean = (s) =>
  safe(
    s
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replaceAll(String.fromCharCode(96), ""),
  );
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Agentes de IA · WordPane CRM</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f8f6;color:#102c24;font:15px/1.5 system-ui,sans-serif}main{max-width:1060px;margin:auto;padding:32px 18px}
header{background:radial-gradient(circle at 90% 10%,#13694d,transparent 48%),#0b3029;color:white;padding:30px;border-radius:20px}
header small{font-weight:650;color:#9af1c7;letter-spacing:1.2px}h1{font-size:clamp(25px,4vw,38px);letter-spacing:-1px;margin:12px 0}p{margin:6px 0}section,nav{display:flex;gap:9px;margin:16px 0;flex-wrap:wrap}
button,input,select,details{border:1px solid #d8e6de;background:white;border-radius:12px;color:inherit;font:inherit;padding:13px}button{text-align:left;flex:1;cursor:pointer;font-size:13px;min-width:110px}b{display:block;font-size:23px}button[aria-pressed=true]{background:#dff8eb;border-color:#008152}input,select{min-width:0;flex:1 1 230px}
details{margin:8px 0;padding:0;overflow-wrap:anywhere}summary{cursor:pointer;display:grid;padding:16px;grid-template-columns:72px 1fr auto 15px;align-items:center;gap:12px;font-weight:600}summary:after{content:'+';color:#007444;font-size:18px}details[open] summary:after{content:'−'}summary small{font-weight:600;color:#547265}
em{font-size:12px;font-style:normal;padding:4px 9px;border-radius:8px;background:#edf2ef;width:fit-content}.s0{background:#ddf8e9;color:#006740}.s1{background:#fff1ce;color:#864500}.s3{background:#dfefff;color:#124985}article{border-top:1px solid #e1ece6;padding:16px;background:#fbfdfc}article small{color:#52685e}h2{font-size:17px;margin:26px 0 10px}output{color:#547265;font-size:14px}
@media(max-width:620px){button{flex:1 1 29%;min-width:95px}summary{grid-template-columns:1fr auto 15px;gap:6px}summary span{grid-row:2;grid-column:1/4}header{padding:21px}}
</style><main><header><small>WORDPANE CRM　 /　 PLANEJAMENTO</small><h1>Agentes de IA e Laboratório</h1><p>Base local 1.8.0 · 14 de dezembro de 2026</p><p>Próxima entrega · Simular uma condição com duas saídas e transferência para a equipe humana.</p></header>
<section aria-label="Filtrar por estado">${["Todos", ...states].map((s, i) => `<button aria-pressed="${!i}">${s}<b>${i ? rows.filter((r) => r.state === s).length : rows.length}</b></button>`).join("")}</section>
<nav><input aria-label="Busca" type=search placeholder="Buscar por recurso ou ID"><select aria-label="Versão"><option value="">Todas as versões</option>${codes.map((_, i) => `<option value="${i}">${clean(labels[i])}</option>`).join("")}</select></nav><output aria-live="polite"></output>
${codes
  .map(
    (_, i) =>
      `<div><h2>${clean(labels[i])}</h2>${rows
        .filter((r) => r.idx === i)
        .map(
          (r) =>
            `<details data-v="${i}" data-s="${states.indexOf(r.state) + 1}"><summary><small>${r.id}</small><span>${clean(r.title)}</span><em class="s${states.indexOf(r.state)}">${r.state}</em></summary><article><strong>Critério de aceite</strong><p>${clean(r.accept)}</p><small>Referência · ${clean(r.links)}</small></article></details>`,
        )
        .join("")}</div>`,
  )
  .join("")}
<script>
const q=document.querySelector('input'),v=document.querySelector('select'),buttons=[...document.querySelectorAll('button')];let state=0;
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function update(){let n=0;for(const d of document.querySelectorAll('details')){d.hidden=!!((state&&+d.dataset.s!==state)||(v.value&&v.value!==d.dataset.v)||!norm(d.textContent).includes(norm(q.value.trim())));if(!d.hidden)n++}
for(const g of document.querySelectorAll('main>div'))g.hidden=!g.querySelector('details:not([hidden])');
document.querySelector('output').textContent=n?n+' de ${rows.length} itens · Abra um item para conferir o critério de aceite.':'Nenhum item encontrado. Altere os filtros.'}
buttons.forEach((b,i)=>b.onclick=()=>{state=i;buttons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));update()});q.oninput=v.onchange=update;update()
</script></main></html>`;
if (process.argv[2]) writeFileSync(process.argv[2], html);
console.log(rows.length, "itens verificados");
