import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'

// Exercita envio multipart, colagem e download. Cria e remove uma tarefa com nome exclusivo no simulador.
const site='http://127.0.0.1:3220'
assert.equal(execFileSync('docker', ['exec','wordpane-crm-local-app-1','printenv','WORDPANE_LOCAL_SIMULATOR'],{encoding:'utf8'}).trim(),'1')
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD)
const browser=await chromium.launch({channel:'chrome',headless:true})
const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1664,height:1050}})
await ctx.route('**/*',r=>new URL(r.request().url()).origin===site?r.continue():r.abort())
const p=await ctx.newPage()
const errors=[]
p.on('pageerror',e=>errors.push(e.name))
p.setDefaultTimeout(12000)
const button=name=>p.getByRole('button',{name,exact:true})
const title='Validação local de anexos '+Date.now()
const field=p.getByLabel('Título da tarefa',{exact:true})
const editor=p.getByRole('textbox',{name:'Comentário da tarefa'})
const files=p.getByRole('list',{name:'Anexos da tarefa'})
const comments=p.getByRole('region',{name:'Histórico de comentários'})
const paste=(locator,name)=>locator.evaluate(async (el,name)=>{
 const dt=new DataTransfer()
 if(!name) dt.setData('text/plain','colagem comum')
 else if(name==='image'){
  const can=document.createElement('canvas');can.width=40;can.height=20
  const blob=await new Promise(r=>can.toBlob(r))
  dt.items.add(new File([blob],name,{type:'image/png'}))
 }else dt.items.add(new File(['Documento local de teste'],name,{type:'text/plain'}))
 const e=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true})
 el.dispatchEvent(e);return e.defaultPrevented
},name)
const get=async()=>{const r=await ctx.request.get(site+'/api/tasks/'+id);assert.equal(r.status(),200);return r.json()}
let id
try{
 const login=await ctx.request.post(site+'/api/auth/sign-in/email',{
  headers:{origin:site},data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD}
 })
 assert.equal(login.status(),200)
 const ready = p.waitForResponse(r => new URL(r.url()).pathname === '/api/tasks' && r.request().method() === 'GET')
 await p.goto(site+'/tarefas',{waitUntil:'domcontentloaded',timeout:30000})
 assert.equal((await ready).status(), 200)
 await button('Nova tarefa').first().click()
 await field.fill(title)
 const cancelPicker = async () => {
  const picker = p.waitForEvent('filechooser')
  await button('Anexar à tarefa').click()
  // Chromium fires cancel on the file input when the native chooser is dismissed.
  await (await picker).element().evaluate(el=>el.dispatchEvent(new Event('cancel',{bubbles:true})))
  assert.equal(await field.inputValue(),title)
 }
 await cancelPicker()
 assert.equal(await paste(field,''),false)
 assert.equal(await paste(field,'criar.txt'),true)
 await button('Remover criar.txt').waitFor()
 await cancelPicker()
 assert(await button('Remover criar.txt').isVisible())
 const creating=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/tasks'&&r.request().method()==='POST')
 await button('Criar tarefa').click()
 const res=await creating
 if(!res.ok())throw Error('Criação falhou '+res.status()+' '+(await res.text()).slice(0,140))
 const {task}=await res.json()
 assert.equal(task.title,title)
 id=task.id
 await files.getByText('criar.txt').waitFor()
 console.log('OK criação com anexo por colagem')
 await button("Editar tarefa").click()
 await field.waitFor()
 await paste(field,'editar.txt')
 await button('Remover editar.txt').waitFor()
 await button('Salvar alterações').click()
 await files.getByText('editar.txt').waitFor()
 console.log('OK edição com anexo')
 await editor.click()
 await p.keyboard.type('Comentário com dois anexos.')
 await paste(editor,'image')
 await button('Remover captura-1.png').waitFor()
 await p.getByLabel('Arquivos do comentário',{exact:true}).setInputFiles({name:'amostra.txt',mimeType:'text/plain',buffer:Buffer.from('arquivo da conversa')})
 await button('Remover amostra.txt').waitFor()
 const before=await get()
 assert.equal(before.comments.length,0);assert.equal(before.attachments.length,2)
 await button('Adicionar comentário').click()
 await comments.getByText('Comentário com dois anexos.').waitFor()
 await comments.getByText('amostra.txt').waitFor()
 await comments.getByText('captura-1.png').waitFor()
 const d=await get()
 assert.equal(d.comments.length,1);assert.equal(d.attachments.filter(a=>a.commentId===d.comments[0].id).length,2)
 const attached=d.attachments.find(x=>x.name==='amostra.txt')
 const download=await ctx.request.get(new URL(attached.url,site).toString())
 assert.equal(await download.text(),'arquivo da conversa')
 console.log('OK comentário com texto, seletor, captura, persistência e download')
 await paste(editor,'invalido.exe')
 await p.getByText(/Envie um arquivo PDF/).waitFor()
 assert.ok(await button('Adicionar comentário').isDisabled())
 await paste(editor,'sozinho.txt')
 await button('Remover sozinho.txt').waitFor()
 await button('Adicionar comentário').click()
 await comments.getByText('sozinho.txt').waitFor()
 await files.getByText('sozinho.txt').waitFor()
 const target=p.getByRole('heading',{name:'Anexos',exact:false}).first()
 await target.click()
 assert.equal(await paste(target,'direto.txt'),true)
 await files.getByText('direto.txt').waitFor()
 await p.reload({waitUntil:'domcontentloaded'})
 await comments.getByText('sozinho.txt').waitFor()
 await files.getByText('direto.txt').waitFor()
 const end=await get()
 assert.equal(end.comments.length,2);assert.equal(end.attachments.length,6)
 assert.equal(end.attachments.filter(a=>a.commentId).length,3)
 assert.equal(end.attachments.find(a=>a.name==='direto.txt').commentId,null)
 console.log('OK rejeição de arquivo, comentário sem texto e colagem direta, após recarregar')
 assert.deepEqual(errors,[])
} finally {
 try{
 if(id){
 const d=await get();assert.equal(d.task.title,title)
 const del=await ctx.request.delete(site+'/api/tasks/'+id,{headers:{origin:site},data:{revision:d.task.revision}})
 assert.equal(del.status(),204)
 console.log('Tarefa temporária removida')
 }
 }finally{await browser.close()}
}
