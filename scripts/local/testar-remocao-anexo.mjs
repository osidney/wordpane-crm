import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'

const site = 'http://127.0.0.1:3220'
assert.equal(execFileSync('docker', ['exec', 'wordpane-crm-local-app-1', 'printenv', 'WORDPANE_LOCAL_SIMULATOR'], { encoding: 'utf8' }).trim(), '1')
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password } = process.env
assert.ok(email && password, 'Defina as credenciais do simulador local.')

const title = 'Remoção local de anexo ' + randomUUID()
const opts = { headers: { origin: site }, maxRedirects: 0 }
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let ctx
let taskUrl
async function detail() {
  const response = await ctx.request.get(taskUrl, opts)
  assert.equal(response.status(), 200)
  const result = await response.json()
  assert.equal(result.task.title, title)
  return result
}

try {
  ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1664, height: 1050 } })
  await ctx.route('**/*', route => new URL(route.request().url()).origin === site ? route.continue() : route.abort())
  const login = await ctx.request.post(site + '/api/auth/sign-in/email', { ...opts, data: { email, password } })
  assert.equal(login.status(), 200)

  const seed = await ctx.request.post(site + '/api/tasks', { ...opts, data: { title, dueAt: new Date().toISOString() } })
  assert.equal(seed.status(), 201)
  const { task } = await seed.json()
  assert.equal(task.title, title)
  taskUrl = site + '/api/tasks/' + task.id
  const content = name => 'Conteúdo de teste em ' + name
  async function add(name, body) {
    const multipart = { file: { name, mimeType: 'text/plain', buffer: Buffer.from(content(name)) } }
    if (body !== undefined) multipart.payload = JSON.stringify({ body })
    const path = body === undefined ? '/attachments' : '/comments'
    const response = await ctx.request.post(taskUrl + path, { ...opts, multipart })
    assert.equal(response.status(), 201, 'Falha ao anexar ' + name)
  }
  const message = 'Conferir a proposta e manter este comentário.'
  await add('previa.txt')
  await add('ficha.txt')
  await add('comentario.txt', message)
  await add('sem-texto.txt', '')
  const initial = await detail()
  assert.equal(initial.attachments.length, 4)
  assert.equal(initial.comments.length, 2)
  const [first, second, third, fourth] = initial.attachments
  const url = file => taskUrl + '/attachments/' + file.id
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  const deletes = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => {
    if (req.method() === 'DELETE') deletes.push(req.url())
  })
  await page.route(site + '/api/tasks/workspace', route => {
    const req = route.request()
    return req.method() === 'PUT'
      ? route.fulfill({ json: { revision: req.postDataJSON().revision + 1 } })
      : route.fallback()
  })
  const button = (root, name) => root.getByRole('button', { name, exact: true })
  const warning = button(page.locator('body:not(:has(dialog[open]))'), 'Fechar aviso').first()
  await page.addLocatorHandler(warning, () => warning.click())
  const clip = button(page, 'Ver anexos de ' + title)
  const preview = page.getByRole('dialog', { name: 'Anexos da tarefa', exact: true })
  const confirmation = page.getByRole('dialog', { name: 'Remover anexo?', exact: true })
  const files = page.getByRole('list', { name: 'Anexos da tarefa' })
  const comments = page.getByRole('region', { name: 'Histórico de comentários' })
  const read = file => preview.locator('pre').filter({ hasText: content(file.name) }).waitFor()
  const remove = (root, file) => button(root, root === preview ? 'Remover anexo' : 'Remover anexo ' + file.name)
  async function confirm(root, file) {
    await remove(root, file).click()
    await confirmation.waitFor()
    assert.ok((await confirmation.textContent()).includes(file.name))
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'DELETE' && r.url() === url(file)),
      button(confirmation, 'Remover anexo').click(),
    ])
    assert.equal(response.status(), 204)
    await confirmation.waitFor({ state: 'hidden' })
    assert.equal((await ctx.request.get(url(file), opts)).status(), 404)
  }
  const loaded = page.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname === '/api/tasks')
  await page.goto(site + '/tarefas', { waitUntil: 'domcontentloaded', timeout: 30000 })
  assert.equal((await loaded).status(), 200)
  await button(page.getByRole('group', { name: 'Visualização', exact: true }), 'Lista').click()
  assert.match(await clip.innerText(), /\b4\b/)
  const listUrl = page.url()
  const documentStart = await page.evaluate(() => performance.timeOrigin)
  await clip.click()
  await read(first)
  await remove(preview, first).click()
  await button(confirmation, 'Cancelar').click()
  await read(first)
  assert.deepEqual(deletes, [])
  assert.equal((await detail()).attachments.length, 4)
  console.log('OK cancelar mantém os arquivos e a prévia aberta')

  await confirm(preview, first)
  await read(second)
  assert.equal(await button(preview, 'Visualizar ' + first.name).count(), 0)
  await button(preview, 'Fechar janela').click()
  await clip.filter({ hasText: /3/ }).waitFor()
  assert.equal(page.url(), listUrl)
  assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart)
  assert.equal((await detail()).task.attachmentCount, 3)
  console.log('OK remoção na prévia, próximo arquivo e contador atualizado')

  await clip.locator('..').getByText(title, { exact: true }).click()
  await page.waitForURL(site + '/tarefas/' + task.id)
  await confirm(files, second)
  await files.getByText(second.name).waitFor({ state: 'hidden' })
  await files.getByText(third.name).waitFor()
  assert.equal((await ctx.request.get(url(third), opts)).status(), 200)
  await confirm(comments, third)
  await files.getByText(third.name).waitFor({ state: 'hidden' })
  await comments.getByText(message).waitFor()
  await comments.getByText(fourth.name).waitFor()
  assert.equal(await comments.getByText(third.name).count(), 0)
  const remaining = await detail()
  assert.deepEqual(remaining.attachments.map(f => f.id), [fourth.id])
  const intact = await ctx.request.get(url(fourth), opts)
  assert.equal(intact.status(), 200)
  assert.equal(await intact.text(), content(fourth.name))
  console.log('OK remoção pela ficha e pelo comentário sem alterar o texto nem o outro arquivo')

  await confirm(comments, fourth)
  const notice = comments.getByText(/(?:anexo|arquivo).*removid[oa]/i)
  await notice.waitFor()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await notice.waitFor()
  await comments.getByText(message).waitFor()
  const end = await detail()
  assert.equal(end.task.attachmentCount, 0)
  assert.equal(end.attachments.length, 0)
  assert.equal(end.comments.length, 2)
  assert.equal(end.comments.find(c => c.id === third.commentId)?.body, message)
  assert.ok(end.comments.some(c => c.id === fourth.commentId))
  assert.deepEqual(deletes, initial.attachments.map(url))
  console.log('OK histórico preservado com aviso para o comentário que só tinha um arquivo')

  await add('ultimo.txt')
  const [single] = (await detail()).attachments
  await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await button(page.getByRole('group', { name: 'Visualização', exact: true }), 'Lista').click()
  await clip.click()
  await read(single)
  await confirm(preview, single)
  await preview.waitFor({ state: 'hidden' })
  await clip.waitFor({ state: 'hidden' })
  assert.equal((await detail()).task.attachmentCount, 0)
  assert.deepEqual(deletes, [...initial.attachments, single].map(url))
  assert.deepEqual(errors, [])
  console.log('OK prévia fechada e clipe oculto ao remover o único anexo na listagem')
} finally {
  try {
    if (taskUrl) {
      const { task } = await detail()
      const response = await ctx.request.delete(taskUrl, { ...opts, data: { revision: task.revision } })
      assert.equal(response.status(), 204)
      console.log('Tarefa temporária removida')
    }
  } finally {
    await browser.close()
  }
}
