const base = "http://127.0.0.1:3220";
const credentials = {email:process.env.LOCAL_ADMIN_EMAIL, password:process.env.LOCAL_ADMIN_PASSWORD};
if (!credentials.email || !credentials.password || !process.env.UAZ_SIM_TOKEN) {
  throw Error("Carregue o arquivo .env.local-test gerado por preparar.mjs.");
}
const cookies = new Map();
async function call(path, method = "GET", data) {
  const response = await fetch(base + path, {
    method, headers:{origin:base,"content-type":"application/json",cookie:[...cookies].map(([k,v])=>k+"="+v).join("; ")},
    body:data === undefined ? undefined : JSON.stringify(data), signal:AbortSignal.timeout(45000)
  });
  for (const cookie of response.headers.getSetCookie()) {
    const pair=cookie.split(";")[0], eq=pair.indexOf("=");
    cookies.set(pair.slice(0,eq),pair.slice(eq+1));
  }
  return response;
}
async function check(response, action) {
  if (!response.ok) throw Error(action+" (HTTP "+response.status+").");
  return response.json();
}
let session = await call("/api/auth/sign-in/email","POST",credentials);
if (session.status===401 || session.status===403) {
  session = await call("/api/auth/sign-up/email","POST",{...credentials,name:"Administrador WordPane"});
}
await check(session,"Entrar no CRM local");
if (process.argv.includes("--agenda")) {
  const { connection } = await check(await call("/api/settings/google"), "Consultar o Google Agenda local");
  const clientId = "wordpane-local.apps.googleusercontent.com";
  if (connection && connection.fields.clientId !== clientId) throw Error("Já existe outra conexão com o Google Agenda.");
  await check(await call("/api/settings/google", "PUT", {
    clientId, clientSecret: "segredo-ficticio", refreshToken: "refresh-ficticio", calendarId: "primary",
  }), "Conectar o Google Agenda simulado");
  await check(await call("/api/calendar/settings", "PUT", { connector: "google" }), "Selecionar o Google Agenda simulado");
  console.log("Google Agenda de demonstração pronta.");
  process.exit(0);
}
await check(await call("/api/settings/uazapi","PUT",{baseUrl:"https://wordpane-demo.uazapi.com",token:process.env.UAZ_SIM_TOKEN}),"Conectar a Uazapi simulada");
await check(await call("/api/settings/asaas","PUT",{environment:"production",apiKey:process.env.ASAAS_SIM_TOKEN,webhookToken:process.env.ASAAS_HOOK_TOKEN}),"Conectar o Asaas simulado");
const name="Cliente de demonstração";
const phone="5511999990000";
const board=await check(await call("/api/pipeline/board"),"Consultar o pipeline");
if (!board.leads.some(l=>l.contact.phone===phone)) {
  await check(await call("/api/contacts","POST",{name,phone,notes:"Contato fictício para testes locais."}),"Criar o contato de teste");
  const updated=await check(await call("/api/pipeline/board"),"Consultar a oferta");
  const lead=updated.leads.find(l=>l.contact.phone===phone);
  await check(await call("/api/pipeline/leads/"+encodeURIComponent(lead.id),"PATCH",{amountCents:9900}),"Preencher o valor da oferta");
}
console.log("Pipeline local pronto. Use o contato "+name+".");
