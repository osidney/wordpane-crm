import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { PDFDocument } from 'pdf-lib'
import { chromium } from 'playwright'

const site = 'http://127.0.0.1:3220'
assert.equal(execFileSync('docker', ['exec', 'wordpane-crm-local-app-1', 'printenv', 'WORDPANE_LOCAL_SIMULATOR'], { encoding: 'utf8' }).trim(), '1')
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password } = process.env
assert.ok(email && password, 'Defina as credenciais do simulador local.')

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const title = 'Prévia local ' + randomUUID()
const headers = { origin: site }
let taskUrl
let ctx
try {
  ctx = await browser.newContext({ viewport: { width: 1664, height: 1050 } })
  // O leitor nativo de PDF usa recursos internos do Chrome.
  await ctx.route(/^https?:/, route => new URL(route.request().url()).origin === site ? route.continue() : route.abort())
  const login = await ctx.request.post(site + '/api/auth/sign-in/email', { headers, data: { email, password }, maxRedirects: 0 })
  assert.equal(login.status(), 200)
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  const warning = page.locator("body:not(:has(dialog[open]))").getByRole("button", { name: "Fechar aviso", exact: true }).first()
  // Alternar as visualizações não deve gravar preferências na conta do simulador.
  await page.route(site + '/api/tasks/workspace', route => {
    const request = route.request()
    if (request.method() !== 'PUT') return route.fallback()
    return route.fulfill({ json: { revision: request.postDataJSON().revision + 1 } })
  })
  const errors = []
  const requests = []
  const downloads = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('popup', () => errors.push('A prévia abriu outra aba.'))
  page.on('download', file => downloads.push(file.suggestedFilename()))

  // Envie separadamente para ter uma ordem de navegação determinística.
  async function upload(url, file, payload) {
    const multipart = { file }
    if (payload) multipart.payload = JSON.stringify(payload)
    const response = await ctx.request.post(url, { headers, multipart, maxRedirects: 0 })
    assert.equal(response.status(), 201, 'Falha ao anexar ' + file.name)
    return response.json()
  }
  const text = 'Prévia de teste com <b>texto literal</b>.'
  const txt = { name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from(text) }
  const doc = await PDFDocument.create()
  doc.addPage().drawText('Teste local')
  const pdf = { name: 'amostra.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }
  const png = { name: 'comentario.png', mimeType: 'image/png', buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 32, height: 32 } }) }
  const { task } = await upload(site + '/api/tasks', txt, { title, dueAt: new Date().toISOString() })
  assert.equal(task.title, title)
  taskUrl = site + '/api/tasks/' + task.id
  await upload(taskUrl + '/attachments', pdf)
  await upload(taskUrl + '/comments', png, { body: 'Imagem do comentário' })

  page.on('request', req => {
    if (req.url().startsWith(taskUrl + '/attachments/')) requests.push(req.url())
  })
  const button = (root, name) => root.getByRole('button', { name, exact: true })
  const clip = button(page, 'Ver anexos de ' + title)
  const modal = page.getByRole('dialog', { name: 'Anexos da tarefa', exact: true })
  const preview = (root, file) => button(root, 'Visualizar ' + file.name)
  const readTxt = () => modal.locator('pre').filter({ hasText: text }).waitFor()
  const readPdf = () => modal.locator('iframe[title="' + pdf.name + '"]').waitFor()
  async function readImage() {
    const image = modal.getByRole('img', { name: png.name, exact: true })
    await image.waitFor()
    await image.evaluate(img => img.decode())
    assert.equal(await image.evaluate(img => img.naturalWidth), 32)
  }
  async function close(escape = false) {
    if (escape) await page.keyboard.press('Escape')
    else await button(modal, 'Fechar janela').click()
    await modal.waitFor({ state: 'hidden' })
  }

  await page.goto(site + '/tarefas', { waitUntil: 'domcontentloaded', timeout: 30000 })
  const views = page.getByRole('group', { name: 'Visualização', exact: true })
  await button(views, 'Lista').click()
  await clip.waitFor()
  assert.match(await clip.innerText(), /\b3\b/)
  assert.equal(await clip.evaluate(el => document.getElementById(el.getAttribute('aria-describedby'))?.textContent), '3 anexos')
  assert.deepEqual(requests, [], 'A lista não deve carregar o conteúdo dos anexos.')
  const listUrl = page.url()
  await clip.click()
  await readTxt()
  assert.ok(requests.length > 0)
  assert.equal(new Set(requests).size, 1, 'A prévia deve buscar somente o anexo selecionado.')
  await button(modal, 'Próximo anexo').click()
  await readPdf()
  await button(modal, 'Anexo anterior').click()
  await readTxt()
  await preview(modal, png).click()
  await readImage()
  assert.deepEqual(downloads, [])
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    modal.getByRole('link', { name: 'Baixar arquivo', exact: true }).click(),
  ])
  assert.equal(download.suggestedFilename(), png.name)
  assert.equal(await download.failure(), null)
  await close(true)
  assert.equal(page.url(), listUrl)
  await clip.waitFor()
  await page.waitForFunction(title => document.activeElement?.getAttribute('aria-label') === 'Ver anexos de ' + title, title, { timeout: 2000 })
  console.log('OK contagem, carregamento sob demanda, navegação, download e Escape')

  await page.setViewportSize({ width: 390, height: 844 })
  const first = requests[0]
  await page.route(first, route => route.fulfill({ status: 404 }), { times: 1 })
  await clip.click()
  await button(modal, 'Tentar novamente').click()
  await readTxt()
  await preview(modal, png).click()
  await readImage()
  await button(modal, 'Ampliar imagem').click()
  await button(modal, 'Ajustar à janela').click()
  assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await close()
  await page.setViewportSize({ width: 1664, height: 1050 })
  console.log('OK recuperação de erro e ampliação da imagem em tela estreita')

  for (const view of ['Kanban', 'Matriz', 'Linha do tempo', 'Calendário']) {
    await button(views, view).click()
    const url = page.url()
    await clip.click()
    await readTxt()
    await close()
    assert.equal(page.url(), url)
    assert.equal(await button(views, view).getAttribute('aria-pressed'), 'true')
  }
  await button(views, 'Lista').click()
  requests.length = 0
  await clip.locator('..').getByText(title, { exact: true }).click()
  await page.waitForURL(site + '/tarefas/' + task.id)
  const detailUrl = page.url()
  const files = page.getByRole('list', { name: 'Anexos da tarefa' })
  const comments = page.getByRole('region', { name: 'Histórico de comentários' })
  await preview(files, pdf).waitFor()
  await preview(comments, png).waitFor()
  assert.deepEqual(requests, [], 'A ficha não deve carregar o conteúdo dos anexos.')
  await page.addLocatorHandler(warning, () => warning.click())
  await preview(files, pdf).click()
  await readPdf()
  await close()
  assert.equal(page.url(), detailUrl)
  await preview(comments, png).click()
  await readImage()
  await close(true)
  assert.equal(page.url(), detailUrl)
  await comments.getByText('Imagem do comentário').waitFor()
  assert.deepEqual(downloads, [png.name])
  assert.deepEqual(errors, [])
  console.log('OK clipe nas cinco visualizações, prévias na ficha e no comentário')
} finally {
  try {
    if (taskUrl) {
      const response = await ctx.request.get(taskUrl, { maxRedirects: 0 })
      assert.equal(response.status(), 200)
      const { task } = await response.json()
      assert.equal(task.title, title)
      const deletion = await ctx.request.delete(taskUrl, { headers, data: { revision: task.revision }, maxRedirects: 0 })
      assert.equal(deletion.status(), 204)
      console.log('Tarefa temporária removida')
    }
  } finally {
    await browser.close()
  }
}
