import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'

const site = 'http://127.0.0.1:3220'
const api = site + '/api/tasks'
assert.equal(execFileSync('docker', ['exec', 'wordpane-crm-local-app-1', 'printenv', 'WORDPANE_LOCAL_SIMULATOR'], { encoding: 'utf8' }).trim(), '1')
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password } = process.env
assert.ok(email && password, 'Defina as credenciais do simulador local.')

const run = randomUUID()
const originTitle = 'Origem local de etiquetas ' + run
const title = 'Reuso local de etiquetas ' + run
const suffix = run.slice(0, 10)
const first = { name: 'Revisão ' + suffix, color: '#942765' }
const second = { name: 'Produção ' + suffix, color: '#126da5' }
const custom = { name: 'Validação ' + suffix, color: '#c54a23' }
const options = { headers: { origin: site }, maxRedirects: 0 }
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let ctx
let authenticated = false

try {
  ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1664, height: 1050 } })
  await ctx.route('**/*', route => new URL(route.request().url()).origin === site ? route.continue() : route.abort())
  const login = await ctx.request.post(site + '/api/auth/sign-in/email', { ...options, data: { email, password } })
  assert.equal(login.status(), 200)
  authenticated = true

  // A única origem das sugestões na criação será uma tarefa já concluída.
  const seed = await ctx.request.post(api, { ...options, data: { title: originTitle, tags: [first, second] } })
  assert.equal(seed.status(), 201)
  const { task: source } = await seed.json()
  assert.equal(source.title, originTitle)
  const completed = await ctx.request.patch(api + '/' + source.id, {
    ...options, data: { status: 'done', revision: source.revision },
  })
  assert.equal(completed.status(), 200)
  assert.equal((await completed.json()).task.status, 'done')

  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const summary = page.getByText('Planejamento e etiquetas', { exact: true })
  const panel = summary.locator('..')
  const input = panel.getByLabel('Nova etiqueta', { exact: true })
  const color = panel.getByLabel('Cor da etiqueta', { exact: true })
  const suggestion = tag => button('Usar etiqueta ' + tag.name)
  const remove = tag => button('Remover etiqueta ' + tag.name)

  async function assertSelected(tag) {
    const chip = remove(tag)
    await chip.waitFor()
    assert.equal(await chip.count(), 1)
    assert.equal(await chip.evaluate(el => el.style.getPropertyValue('--task-tag-color').trim()), tag.color)
    assert.equal(await suggestion(tag).count(), 0)
  }

  async function assertNoDuplicate(tag) {
    await input.fill('  ' + tag.name.toUpperCase().replace(' ', '   ') + ' ')
    await panel.getByText('Esta etiqueta já está na tarefa.', { exact: true }).waitFor()
    assert.ok(await panel.getByRole('button', { name: 'Adicionar', exact: true }).isDisabled())
    await input.press('Enter')
    await assertSelected(tag)
    await input.fill('')
  }

  async function save(label, url, method, expectedTags) {
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url() === url && r.request().method() === method),
      button(label).click(),
    ])
    assert.equal(res.status(), method === 'POST' ? 201 : 200)
    const { task } = await res.json()
    assert.equal(task.title, title)
    const detail = await ctx.request.get(api + '/' + task.id, options)
    assert.equal(detail.status(), 200)
    assert.deepEqual((await detail.json()).task.tags, expectedTags)
    return task.id
  }

  const ready = page.waitForResponse(r => new URL(r.url()).pathname === '/api/tasks' && r.request().method() === 'GET')
  await page.goto(site + '/tarefas', { waitUntil: 'domcontentloaded', timeout: 30000 })
  assert.equal((await ready).status(), 200)
  await button('Nova tarefa').first().click()
  await page.getByLabel('Título da tarefa', { exact: true }).fill(title)
  await summary.click()
  await input.fill('revisao ' + suffix)
  await suggestion(first).click()
  await assertSelected(first)
  await assertNoDuplicate(first)
  await input.fill(custom.name)
  await color.fill(custom.color)
  await input.press('Enter')
  await assertSelected(custom)
  const id = await save('Criar tarefa', api, 'POST', [first, custom])
  console.log('OK criação com etiqueta de tarefa concluída, busca sem acento, cor personalizada e bloqueio de duplicata')

  await button('Editar tarefa').first().waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Editar tarefa').first().click()
  await summary.click()
  await assertSelected(first)
  await remove(custom).click()
  await input.fill(second.name.toLowerCase())
  await suggestion(second).waitFor()
  assert.equal(await color.inputValue(), second.color)
  await input.press('Enter')
  await assertSelected(second)
  await assertNoDuplicate(second)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 2), 'Planejamento ultrapassou a largura no celular.')
  assert.equal(await save('Salvar alterações', api + '/' + id, 'PATCH', [first, second]), id)
  assert.deepEqual(errors, [])
  console.log('OK edição em tela estreita, remoção, reuso por Enter, cores mantidas e sem duplicatas')
} finally {
  try {
    // Localize também a criação cuja resposta possa ter sido interrompida.
    if (authenticated) {
      const list = await ctx.request.get(api, options)
      assert.equal(list.status(), 200)
      const { items, team } = await list.json()
      assert.ok(team.current)
      const own = items.filter(t => t.creatorId === team.current && [originTitle, title].includes(t.title))
      const deletions = await Promise.all(own.map(t =>
        ctx.request.delete(api + '/' + t.id, { ...options, data: { revision: t.revision } })
      ))
      for (const res of deletions) assert.equal(res.status(), 204)
      console.log('Tarefas temporárias removidas', deletions.length)
    }
  } finally {
    await browser.close()
  }
}
