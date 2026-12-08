import http from "node:http";
import https from "node:https";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";

const file = "/data/simulacao.json";
const state = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) :
  { customers: [], payments: [], messages: [], hooks: [] };
state.subscriptions ??= [];
state.calendarEvents ??= [];
state.uazProducts ??= [];
function save() {
  writeFileSync(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
  renameSync(file + ".tmp", file);
}
function json(res, code, value) {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
}
async function rawBody(req) {
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1048576) throw Error("Tamanho excedido");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
async function body(req) {
  return JSON.parse(await rawBody(req) || "{}");
}
// Este processo só existe no Compose local. Os nomes DNS dos provedores apontam
// para o contêiner nesta rede e o certificado é gerado para cada instalação.
async function provider(req, res) {
  const url = new URL(req.url, "https://simulador");
  const path = url.pathname;
  if (req.headers.host === "wordpane-demo.uazapi.com") {
    if (req.headers.token !== process.env.UAZ_SIM_TOKEN) return json(res, 401, {});
    if (path === "/chat/avatar" && req.method === "POST") return json(res, 200, { url: "" });
    if (path === "/instance/status" || path === "/instance/connect") {
      return json(res, 200, {instance:{id:"wordpane-local",name:"WhatsApp de demonstração",status:"connected",isBusiness:true},
        status:{connected:true,jid:{User:"5511980000000",Server:"s.whatsapp.net"}}});
    }
    if (req.method === "POST" && path.startsWith("/business/catalog/")) {
      const input = await body(req);
      if (path === "/business/catalog/list") {
        if (input.jid !== "5511980000000@s.whatsapp.net") return json(res, 422, {});
        const start = Number(input.after || 0);
        const limit = start+50;
        return json(res, 200, {response:{products:state.uazProducts.slice(start,limit),next:state.uazProducts.length>limit ? String(limit) : undefined}});
      }
      const index = state.uazProducts.findIndex(item=>item.id===input.id);
      if (path === "/business/catalog/info") {
        return index<0 ? json(res,404,{}) : json(res,200,{response:state.uazProducts[index]});
      }
      if (path === "/business/catalog/delete") {
        if (index<0) return json(res,404,{});
        state.uazProducts.splice(index,1);
        save();
        return json(res,200,{response:{id:input.id}});
      }
      if (path === "/business/catalog/save") {
        if (!input.name || !input.image_url || (input.id && index<0)) return json(res,422,{});
        const product = {id:input.id || randomUUID(),name:input.name,description:input.description,
          retailer_id:input.retailer_id,price:input.price || "",currency:input.currency || "",
          is_hidden:input.is_hidden ?? false,is_sanctioned:false,status_info:{status:"approved"},
          media:{images:[{id:"image",original_image_url:input.image_url}]}};
        if (index<0) state.uazProducts.unshift(product);
        else state.uazProducts[index]=product;
        save();
        return json(res,200,{response:product});
      }
      return json(res,404,{});
    }
    if (path === "/webhook" && req.method === "GET") return json(res, 200, state.hooks);
    if (path === "/webhook" && req.method === "POST") {
      const update = await body(req);
      state.hooks = state.hooks.filter(h => h.id !== update.id);
      if (update.action !== "delete") state.hooks.push({ id: update.id || randomUUID(), url:update.url });
      save();
      return json(res, 200, {});
    }
    if (req.method === "POST" && ["/message/edit", "/message/delete"].includes(path)) {
      const data = await body(req);
      const message = state.messages.find(m => m.id === data.id);
      if (!message) return json(res, 404, {});
      if (path === "/message/edit") message.text = data.text;
      else state.messages = state.messages.filter(m => m.id !== data.id);
      save();
      return json(res, 200, { id: message.id });
    }
    if (req.method === "POST" && ["/send/menu", "/send/text", "/send/carousel", "/send/media"].includes(path)) {
      const message = await body(req);
      const id = randomUUID();
      state.messages.unshift({id, number:message.number, text:message.text || "", choices:message.choices || [], cards:(message.carousel || []).map(c=>({text:c.text,buttons:c.buttons.map(b=>b.text)})), time:new Date().toISOString()});
      save();
      return json(res, 200, {messageid:id,status:"sent"});
    }
    return json(res, 404, {});
  }
  if (!["api.asaas.com","api-sandbox.asaas.com"].includes(req.headers.host) ||
      req.headers.access_token !== process.env.ASAAS_SIM_TOKEN) return json(res, 401, {});
  const paginate = rows => {
    const start=Number(url.searchParams.get("offset") || 0),limit=Number(url.searchParams.get("limit") || 20);
    return {hasMore:start+limit<rows.length,data:rows.slice(start,start+limit)};
  };
  if (path === "/v3/customers" && req.method === "GET") {
    const document = url.searchParams.get("cpfCnpj");
    return json(res, 200, paginate(state.customers.filter(c => !document || c.cpfCnpj === document)));
  }
  if (path.startsWith("/v3/customers/") && req.method === "GET") {
    const customer=state.customers.find(c=>path==="/v3/customers/"+c.id);
    return json(res,customer?200:404,customer??{});
  }
  if (path === "/v3/customers" && req.method === "POST") {
    const data = await body(req);
    const customer = {id:"cus_local_"+randomUUID(),name:data.name,cpfCnpj:data.cpfCnpj,phone:data.phone,mobilePhone:data.mobilePhone};
    state.customers.push(customer); save();
    return json(res, 200, customer);
  }
  if(path==="/v3/subscriptions" && req.method==="GET"){
    const ref=url.searchParams.get("externalReference");
    return json(res,200,paginate(state.subscriptions.filter(s=>(!s.deleted||url.searchParams.has("includeDeleted"))&&(!ref||s.externalReference===ref))));
  }
  if(path==="/v3/subscriptions" && req.method==="POST"){
    const data=await body(req);
    const sub={...data,id:"sub_local_"+randomUUID(),status:"ACTIVE"};
    state.subscriptions.push(sub);
    const id="pay_local_"+randomUUID();
    state.payments.push({...data,id,subscription:sub.id,status:"PENDING",dueDate:data.nextDueDate,invoiceUrl:"https://simulador.asaas.com/i/"+id});
    save();return json(res,200,sub);
  }
  const sub=state.subscriptions.find(s=>path==="/v3/subscriptions/"+s.id||path==="/v3/subscriptions/"+s.id+"/payments");
  if(sub && req.method==="GET")return json(res,200,path.endsWith("/payments")?paginate(state.payments.filter(p=>p.subscription===sub.id&&!p.deleted)):sub);
  if(sub && req.method==="DELETE"){
    sub.deleted=true;
    for(const p of state.payments)if(p.subscription===sub.id&&["PENDING","OVERDUE"].includes(p.status))p.deleted=true;
    save();return json(res,200,{id:sub.id,deleted:true});
  }
  if (path === "/v3/payments" && req.method === "GET") {
    const ref = url.searchParams.get("externalReference");
    const from=url.searchParams.get("dueDate[ge]"),to=url.searchParams.get("dueDate[le]"),status=url.searchParams.get("status");
    return json(res, 200, paginate(state.payments.filter(p => !p.deleted && (!ref || p.externalReference===ref) &&
      (!status || p.status===status) && (!from || p.dueDate>=from) && (!to || p.dueDate<=to))));
  }
  if (path === "/v3/payments" && req.method === "POST") {
    const data = await body(req);
    const id = "pay_local_"+randomUUID();
    const payment = { id, customer:data.customer, billingType:data.billingType, externalReference:data.externalReference,
      description:data.description, dueDate:data.dueDate, value:data.value, status:"PENDING",
      invoiceUrl:"https://simulador.asaas.com/i/"+id };
    state.payments.push(payment); save();
    return json(res, 200, payment);
  }
  const demonstrationPix = state.payments.find(p => path === "/v3/payments/"+p.id+"/pixQrCode" && p.billingType === "PIX" && !p.deleted);
  if(demonstrationPix && req.method === "GET") {
    return json(res, 200, { encodedImage: "iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAYAAAA9zQYyAAAAAklEQVR4AewaftIAAASbSURBVO3BUW5kyREEQY9E3//KLv4tBFUDKu7jkMwJs/iBqiWGqkWGqkWGqkWGqkWGqkWGqkWGqkWGqkWGqkWGqkWGqkWGqkVefEISfguVd5JwQ+VGEt5R+S5J+C1UbgxViwxViwxViwxViwxVi7x4kMp3ScItlZMk3EjCicqtJJyonCThROWWyndJwhOGqkWGqkWGqkWGqkWGqkVe/AFJeIrKU5JwonKShKck4bdIwlNUvtJQtchQtchQtchQtchQtchQtciLv5jKSRK+msoTVOofQ9UiQ9UiQ9UiQ9UiQ9UiL+r/pvLTJOFE5W80VC0yVC0yVC0yVC0yVC3y4g9Q+YmScKJykoQTlZMkvKPyW6j8FkPVIkPVIkPVIkPVIkPVIi8elIT6d5JwovLVkvDbDVWLDFWLDFWLDFWLDFWLxA/Uf0nCicqNJHw1lfrHULXIULXIULXIULXIULXIULXIi09IwonKSRLeUXlCEm6pnKjcSMJTVE6S8NWScKJyIwnvqJwk4UTlxlC1yFC1yFC1yFC1yFC1yItvloQbKicqt5JwovLbJeEdlROVkyScqJyofJehapGhapGhapGhapGhapEXP5TKjSScqLyj8pVU3knCd0nCDZWTJJyo3FJ5wlC1yFC1yFC1yFC1yFC1SPzApSTcUHknCU9QOUnCOyonSThRuZGEd1R+miScqNxIwlNUbgxViwxViwxViwxViwxVi7z4BJWTJNxSOUnCicpJEn4alXeS8ASVW0m4kYQbKu8k4UTlCUPVIkPVIkPVIkPVIkPVIkPVIvEDD0nCU1SekISvpvKUJDxB5VYSfhqVG0PVIkPVIkPVIkPVIkPVIi8+IQk3VN5Jwo0k3FB5JwknKidJOEnCicpXUzlJwi2VkyScqJwk4R2VkyQ8YahaZKhaZKhaZKhaZKha5MUnqNxIwjsqN1RuJOEdlSeo/CYqN1ROknCi8k4SvtJQtchQtchQtchQtchQtciLT0jCDZWvloQTlaeonCThKSo3knArCU9QOUnCOyonSXjCULXIULXIULXIULXIULVI/MBfKgknKk9IwjsqJ0k4UTlJwonKU5JwovLTDFWLDFWLDFWLDFWLDFWLDFWLvPiEJPwWKj9REk5UTpLwlCScqDwhCe+onCThROXGULXIULXIULXIULXIULXIiwepfJck3FI5ScKJykkSbql8F5UnJOEpKk8YqhYZqhYZqhYZqhYZqhZ58Qck4SkqX03lJAknKreScEPlJAknSfhNknCicmOoWmSoWmSoWmSoWmSoWuRF/Y8knKh8NZWTJJyofLUknKicJOGWyhOGqkWGqkWGqkWGqkWGqkVe/MWScCMJN1TeUbmhcpKEE5V3knCiciMJJyrvJOGGyo2hapGhapGhapGhapGhapGhapEXf4DKT6RykoQbKreScKJyQ+UkCe+onCThROUpKidJeMJQtchQtchQtchQtchQtciLByXhN0nCE5LwXZJwovKUJPwWQ9UiQ9UiQ9UiQ9UiQ9Ui8QNVSwxViwxViwxViwxViwxViwxViwxViwxViwxViwxViwxVi/wHazufaV3IIoQAAAAASUVORK5CYII=", payload: "PIX-FICTICIO-"+demonstrationPix.id });
  }
  const payment = state.payments.find(p => path === "/v3/payments/"+p.id);
  if (payment && req.method === "DELETE") {
    if (!["PENDING","OVERDUE"].includes(payment.status)) return json(res, 400, {});
    payment.deleted=true; save();
    return json(res, 200, {id:payment.id,deleted:true});
  }
  if (payment && req.method === "GET") return json(res, 200, payment);
  return json(res, 404, {});
}
const escape = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function page(res, title, html) {
  res.writeHead(200, {"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff",
    "content-security-policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
  res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+
    title+' · WordPane CRM</title><style>body{margin:0;background:#f4f7f6;color:#152d25;font:16px/1.5 system-ui}main{max-width:40rem;margin:3rem auto;padding:0 1rem}h1{font-size:1.7rem}article{background:white;border:1px solid #dde4e0;border-radius:12px;margin:1rem 0;padding:1.25rem}p{white-space:pre-wrap}a{color:#175c45}.button,button{display:inline-block;background:#146146;color:white;padding:.6rem 1rem;border:0;border-radius:6px;text-decoration:none;font:inherit;cursor:pointer}</style><main><a href="/">WordPane CRM · Simulador local</a><h1>'+title+'</h1>'+html+'</main></html>');
}
async function viewer(req,res) {
  if (req.headers.host !== "127.0.0.1:3221" && req.headers.host !== "localhost:3221") return json(res,403,{});
  const path = new URL(req.url,"http://localhost").pathname;
  if (path === "/" && req.method === "GET") {
    const messages=state.messages.map(m => {
      const buttons=m.choices.map(c=>{
        if (typeof c !== "string") return "";
        const [label,target] = c.split("|");
        const payment=state.payments.find(p => "url:"+p.invoiceUrl === target);
        return payment ? '<a class="button" href="/i/'+payment.id+'">'+escape(label)+'</a>' : '<span class="button">'+escape(label)+'</span>';
      }).join(" ");
      const cards=(m.cards || []).map(c=>"<article><p>"+escape(c.text)+"</p>"+c.buttons.map(b=>'<span class="button">'+escape(b)+'</span>').join(" ")+"</article>").join("");
      return "<article><p>"+escape(m.text)+"</p>"+buttons+cards+"</article>";
    }).join("");
    return page(res,"WhatsApp do cliente",'<p>Mensagens capturadas neste computador. Atualize a página depois de enviar uma cobrança no CRM.</p>'+
      (messages || "<article>Nenhuma mensagem recebida.</article>"));
  }
  const payment = state.payments.find(p => path === "/i/"+p.id || path === "/i/"+p.id+"/receber");
  if (!payment) return json(res,404,{});
  if (req.method === "POST" && path.endsWith("/receber")) {
    if (req.headers.origin !== "http://"+req.headers.host) return json(res,403,{});
    const hook=state.hooks.find(h=>new URL(h.url).pathname.startsWith("/api/webhooks/uazapi/"));
    if (!hook) return json(res,409,{error:"Configure o número de demonstração."});
    const org = new URL(hook.url).pathname.split("/").pop();
    payment.status="RECEIVED"; save();
    const result=await fetch("http://app:3000/api/webhooks/asaas/"+encodeURIComponent(org)+"/production",{
      method:"POST",headers:{"content-type":"application/json","asaas-access-token":process.env.ASAAS_HOOK_TOKEN},
      body:JSON.stringify({id:"evt_"+payment.id,event:"PAYMENT_RECEIVED",payment:{id:payment.id,externalReference:payment.externalReference}}),
      signal:AbortSignal.timeout(12000)
    });
    if (!result.ok) return json(res,503,{error:"O CRM ainda não confirmou. Reabra a fatura para tentar novamente."});
    payment.notified=true; save(); res.writeHead(303,{location:"/i/"+payment.id}); return res.end();
  }
  if (req.method!=="GET" || path.endsWith("/receber")) return json(res,405,{});
  const value=Number(payment.value).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  return page(res,"Fatura de demonstração","<article><h2>"+escape(value)+"</h2><p>"+escape(payment.description)+"</p><p>Vencimento "+escape(payment.dueDate.split("-").reverse().join("/"))+"</p>"+
    (payment.notified?"<p>Pagamento simulado e comunicado ao CRM.</p>":'<form method="post" action="/i/'+payment.id+'/receber"><button>Simular pagamento</button></form>')+"</article>");
}
async function googleCalendar(req, res) {
  const { pathname } = new URL(req.url, "http://simulador");
  const token = "google-token-local";
  if (req.method === "POST" && pathname === "/token") {
    const fields = new URLSearchParams(await rawBody(req));
    if (fields.get("client_id") !== "wordpane-local.apps.googleusercontent.com" ||
        fields.get("client_secret") !== "segredo-ficticio" ||
        fields.get("refresh_token") !== "refresh-ficticio")
      return json(res, 401, { error: "Credenciais de demonstração inválidas." });
    return json(res, 200, { access_token: token, expires_in: 3600 });
  }

  if (req.headers.authorization !== "Bearer " + token) return json(res, 401, {});
  const base = "/calendars/primary/events";
  if (pathname === base && req.method === "GET")
    return json(res, 200, { summary: "Google Agenda de demonstração", items: state.calendarEvents });
  if (pathname === base && req.method === "POST") {
    const { summary, start, end } = await body(req);
    const id = "evt_local_" + randomUUID();
    const event = { id, summary, start, end, hangoutLink: "https://meet.example.invalid/" + id };
    state.calendarEvents.push(event);
    save();
    return json(res, 200, event);
  }

  const event = state.calendarEvents.find(item => pathname === base + "/" + item.id);
  if (!event) return json(res, 404, {});
  if (req.method === "GET") return json(res, 200, event);
  if (req.method === "PATCH") {
    const { start, end } = await body(req);
    Object.assign(event, { start, end });
    save();
    return json(res, 200, event);
  }
  if (req.method === "DELETE") {
    state.calendarEvents = state.calendarEvents.filter(item => item.id !== event.id);
    save();
    res.writeHead(204);
    return res.end();
  }
  return json(res, 405, {});
}

function serve(handler) {
  return (req,res) => handler(req,res).catch(() => json(res,500,{error:"Falha no simulador local."}));
}
https.createServer({key:readFileSync("/demo/key.pem"),cert:readFileSync("/demo/cert.pem")},serve(provider)).listen(443);
http.createServer(serve(viewer)).listen(8080);
http.createServer(serve(googleCalendar)).listen(8082);
