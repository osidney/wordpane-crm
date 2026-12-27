import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'

// Duas conversas do seed local. Histórico e atualizações de leitura são simulados no navegador.
const site='http://127.0.0.1:3220'
assert.equal(execFileSync('docker', ['exec','wordpane-crm-local-app-1','printenv','WORDPANE_LOCAL_SIMULATOR'], {encoding:'utf8'}).trim(), '1')
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD)
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1664,height:1050}})
  const login=await ctx.request.post(site+'/api/auth/sign-in/email',{
    headers:{origin:site},
    data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD}
  })
  assert.equal(login.status(),200)
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===site?r.continue():r.abort())
  const p=await ctx.newPage()
  const go=async name=>{
    await p.goto(site+'/'+name,{waitUntil:'domcontentloaded',timeout:30000})
    await p.waitForSelector('[aria-label="Lista de conversas"]')
  }
  const errors=[]
  p.on('pageerror',e=>errors.push(e.name))
  p.setDefaultTimeout(10000)
  const names=['Leitura simulada Alfa','Leitura simulada Beta']
  const list=p.locator('[aria-label="Lista de conversas"]')
  const scroller=p.locator('[data-thread-scroll]')
  const click=i=>list.getByRole('button',{name:new RegExp(names[i])}).first().click()
  const prefix=i=>i===0?'alfa':'beta'
  const ids=[]
  const unread=[120,0]
  const read=[]
  let hold, held, size=1000
  const rows=(conversationId, i, count=1000)=>Array.from({length:count},(_,k)=>({
    id:prefix(i)+'-'+k, conversationId, direction:k%2===0?'in':'out',
    type:'text', text: k===16?'Procura dirigida':('Exemplo '+k+' · '+'Mensagem de teste. '.repeat(1+k%12)),
    createdAt:new Date(Date.now()-((count-k)*60000)).toISOString(), status:'delivered', error:null,
    aiGenerated:false, origin:'operator', media:null, quotable:false, replyTo:null,
  }))
  const visible=async selector=>p.waitForFunction(s=>{
    const el=document.querySelector('[data-thread-scroll]'), item=el?.querySelector(s)
    if (!el||!item) return false
    const bounds=el.getBoundingClientRect(), point=item.getBoundingClientRect()
    return point.top>=bounds.top-1 && point.top<bounds.bottom
  }, selector,{timeout:10000})
  const checkBottom=async()=>{
    await visible('[data-message-id="beta-999"]')
    await p.waitForFunction(()=>{ const el=document.querySelector('[data-thread-scroll]');return el.scrollHeight-el.clientHeight-el.scrollTop<2 })
    await p.waitForTimeout(250)
    assert.ok(await scroller.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<2))
    assert.ok(await scroller.locator('[data-message-id]').count()<80)
    assert.equal(await scroller.locator('[data-unread-start]').count(),0)
  }
  await p.route(url=>url.pathname==='/api/conversations'||url.pathname.startsWith('/api/conversations/'),async r=>{
    const req=r.request(), u=new URL(req.url())
    if(u.origin!==site)return r.abort()
    const [id,kind]=u.pathname.slice('/api/conversations/'.length).split('/')
    const i=ids.indexOf(id)
    if(req.method()!=='GET'){
      if(i>=0&&req.method()==='PATCH'&&req.postDataJSON()?.markRead){
        read.push(i)
        unread[i]=0
      }
      return r.fulfill({json:{ok:true}})
    }
    if(u.pathname==='/api/conversations'){
      const res=await r.fetch(), data=await res.json()
      const active=data.conversations.filter(c=>!c.group&&!c.postponedUntil&&!c.archived)
      if(!ids.length && active.length>=2) ids.push(...active.slice(0,2).map(c=>c.id))
      for(const c of data.conversations) {
        const k=ids.indexOf(c.id)
        if(k<0)continue
        c.contact.name=names[k]
        c.unreadCount=unread[k]
        c.preview='Conversa simulada'
      }
      return r.fulfill({response:res,json:data})
    }
    if(i>=0 && kind==='messages'){
      if(i===0 && hold){held();await hold}
      return r.fulfill({json:{messages:rows(id,i,size)}})
    }
    if(i>=0 && kind==='notes')return r.fulfill({json:{notas:[]}})
    if(i>=0 && kind==='eventos')return r.fulfill({json:{eventos:[]}})
    return r.fallback()
  })
  await go('inbox')
  await list.getByText(names[0],{exact:true}).first().waitFor({state:'visible',timeout:15000})
  await click(0)
  await visible('[data-unread-start="alfa-760"]')
  await visible('[data-message-id="alfa-760"]')
  await p.waitForTimeout(350)
  const top=await scroller.evaluate(el=>el.querySelector('[data-unread-start]')?.getBoundingClientRect().top-el.getBoundingClientRect().top)
  assert.ok(top>=0 && top<40,'Primeira pendência deve ficar no início da janela, posição '+top)
  assert.equal(read[0],0)
  console.log('Primeira das 120 entradas não lidas no topo, respostas intercaladas, divisor a '+top+' px.')
  await click(1)
  await checkBottom()
  await scroller.locator('[data-message-id="beta-999"]').evaluate(el=>el.style.paddingBottom='260px')
  await p.waitForTimeout(450)
  await checkBottom()
  await scroller.hover()
  await p.mouse.wheel(0,-1200)
  await p.waitForTimeout(450)
  assert.ok(await scroller.evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight>300))
  console.log('Conversa lida com 1.000 itens, altura tardia e rolagem manual OK.')
  await p.getByRole('button',{name:'Buscar nesta conversa',exact:true}).click()
  const search=p.getByRole('textbox',{name:'Buscar nesta conversa'})
  await search.fill('Procura dirigida')
  await search.press('Enter')
  await visible('[data-message-id="beta-16"]')
  console.log('Busca em mensagem fora da janela OK.')
  let release
  const started=new Promise(resolve=>{held=resolve})
  hold=new Promise(resolve=>{release=resolve})
  const before=read.filter(i=>i===0).length
  await click(0)
  await Promise.race([started,p.waitForTimeout(3200).then(()=>{throw Error('Consulta de Alfa não começou')})])
  await click(1)
  await checkBottom()
  release()
  await p.waitForTimeout(450)
  await checkBottom()
  assert.equal(read.filter(i=>i===0).length,before,'Histórico que não abriu foi marcado como lido')
  console.log('Troca Beta → Alfa → Beta com resposta atrasada OK.')
  {
    // Uma nova leitura do mesmo histórico reproduz o acréscimo de um item sem publicar eventos.
    hold=null
    size=80
    await go('inbox?qa=boundary')
    await click(0)
    await visible('[data-message-id="alfa-79"]')
    await scroller.hover()
    await p.mouse.wheel(0,-1200)
    await p.waitForTimeout(450)
    const firstVisible=()=>scroller.evaluate(el=>[...el.querySelectorAll('[data-message-id]')].find(m=>m.getBoundingClientRect().bottom>el.getBoundingClientRect().top)?.dataset.messageId)
    const anchor=await firstVisible()
    assert.ok(anchor)
    size=81
    await click(0)
    await scroller.locator('[data-message-id="alfa-80"]').waitFor({state:'attached'})
    await p.waitForTimeout(300)
    assert.equal(await firstVisible(),anchor,'A mensagem 81 deslocou a leitura manual')
    await scroller.hover()
    await p.mouse.wheel(0,30000)
    await visible('[data-message-id="alfa-80"]')
    await p.waitForTimeout(400)
    assert.ok(await scroller.locator('[data-message-id]').count()<80)
    assert.ok(await scroller.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop<2))
    console.log('Transição de 80 para 81, posição de leitura e reativação da janela OK.')
  }
  size=18
  unread[0]=1
  await go('inbox?qa=curta')
  await click(0)
  await visible('[data-unread-start="alfa-16"]')
  await visible('[data-message-id="alfa-17"]')
  console.log('Histórico curto com uma pendência e resposta intercalada OK.')
  assert.deepEqual(errors,[])
} finally {await browser.close()}
