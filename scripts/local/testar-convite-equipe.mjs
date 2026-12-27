// node --env-file=.env.local-test scripts/local/testar-convite-equipe.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'

const site = 'http://127.0.0.1:3220'
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password } = process.env
assert.ok(email && password, 'Defina as credenciais do proprietário do simulador local.')

const run = randomUUID()
const original = { name: 'Convidada local', email: 'convite-' + run + '@example.test' }
const edited = { name: 'Colaboradora local', email: 'equipe-' + run + '@example.test', password: randomUUID() }
const admin = '/api/settings/team/invitations'
const preview = '/api/team-invitations/preview'
const accept = '/api/team-invitations/accept'
const team = '/api/settings/team'

function checkSimulator() {
  const env = execFileSync('docker', ['exec', 'wordpane-crm-local-app-1', 'printenv',
    'WORDPANE_LOCAL_SIMULATOR', 'APP_BASE_URL'], { encoding: 'utf8' })
  assert.ok(env.trim() === '1\n' + site, 'Execute somente no simulador local de demonstração.')
}

function sql(ownerId, input) {
  checkSimulator()
  return execFileSync('docker', [
    'exec', '-i', 'wordpane-crm-local-postgres-1', 'psql', '-XqAt', '-U', 'postgres', '-d', 'wordpane',
    '-v', 'ON_ERROR_STOP=1', '-v', 'owner=' + ownerId, '-v', 'original=' + original.email,
    '-v', 'edited=' + edited.email,
  ], { input, encoding: 'utf8' }).trim()
}

function cleanup(ownerId) {
  // Só endereços aleatórios que estavam livres antes da emissão. Não apague contas com outros vínculos.
  const remaining = sql(ownerId, String.raw`
    begin;
    select organization_id as org from member where id=:'owner' and role='owner' for share \gset
    delete from team_invite_link where organization_id=:'org' and inviter_id=:'owner'
      and email in (:'original', :'edited');
    delete from "user" u using member m
      where u.email in (:'original', :'edited') and u.id=m.user_id and m.organization_id=:'org'
        and m.role='member' and not exists (select from member x where x.user_id=u.id and x.id<>m.id);
    select (select count(*) from "user" where email in (:'original', :'edited'))
         + (select count(*) from team_invite_link where email in (:'original', :'edited'));
    commit;
  `)
  assert.equal(remaining, '0', 'Confira os dados temporários do ensaio de convites.')
}

async function request(path, method, data, cookie, expected) {
  const response = await fetch(site + path, {
    method, redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { origin: site, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(data),
  })
  assert.equal(response.status, expected, method + ' ' + path + ' retornou HTTP ' + response.status)
  return response
}

async function login(credentials) {
  const res = await request('/api/auth/sign-in/email', 'POST', credentials, null, 200)
  const cookie = res.headers.getSetCookie().map(line => line.split(';')[0]).join('; ')
  assert.ok(cookie, 'A autenticação deve criar uma sessão.')
  return cookie
}

async function issue(cookie, data, status) {
  const response = await request(admin, 'POST', data, cookie, status)
  const { url, expiresAt } = await response.json()
  const prefix = site + '/convite#'
  assert.ok(url?.startsWith(prefix) && url.length > prefix.length, 'Formato de link inesperado.')
  assert.match(response.headers.get('cache-control') || '', /no-store/)
  assert.ok(Date.parse(expiresAt) > Date.now())
  return url.slice(prefix.length)
}

async function pending(cookie) {
  const response = await request(admin, 'GET', undefined, cookie, 200)
  const { invitations } = await response.json()
  return invitations.find(row => row.email === original.email)
}

checkSimulator()
const owner = await login({ email, password })
let member, scope
try {
  const directory = await (await request(team, 'GET', undefined, owner, 200)).json()
  const self = directory.members.find(m => m.email === email.toLowerCase() && m.role === 'owner')
  assert.ok(directory.canManage && self, 'A credencial de teste deve pertencer ao proprietário.')
  assert.equal(sql(self.id, `
    select count(*) from member where id=:'owner' and role='owner'
      and not exists (select from "user" where email in (:'original', :'edited'))
      and not exists (select from team_invite_link where email in (:'original', :'edited'));
  `), '1')
  scope = self.id

  await request(admin, 'POST', { name: original.name, email }, owner, 409)
  const first = await issue(owner, original, 201)
  const invitation = await pending(owner)
  assert.ok(invitation?.id && invitation.name === original.name)
  assert.equal(Date.parse(invitation.expiresAt) - Date.parse(invitation.createdAt), 48 * 60 * 60 * 1000)
  assert.ok(!JSON.stringify(invitation).includes(first) && !('tokenHash' in invitation) && !('token_hash' in invitation))
  const response = await request(preview, 'POST', { token: first }, null, 200)
  assert.match(response.headers.get('cache-control') || '', /no-store/)
  const details = await response.json()
  assert.ok(details.name === original.name && details.email === original.email && details.organizationName)
  console.log('OK emissão e prévia sem sessão, com proteção do e-mail do proprietário')

  const token = await issue(owner, { id: invitation.id }, 200)
  assert.ok(token !== first)
  await request(preview, 'POST', { token: first }, null, 410)
  await request(accept, 'POST', { token, ...edited }, null, 200)
  assert.ok(!(await pending(owner)))
  await request(accept, 'POST', { token, ...original, password: randomUUID() }, null, 410)
  const updated = await (await request(team, 'GET', undefined, owner, 200)).json()
  const created = updated.members.find(m => m.email === edited.email)
  assert.ok(created && created.name === edited.name && created.role === 'member' && !created.invitationPending)
  assert.ok(!updated.members.some(m => m.email === original.email))
  member = await login({ email: edited.email, password: edited.password })
  const session = await (await request('/api/auth/get-session', 'GET', undefined, member, 200)).json()
  assert.ok(session?.user?.email === edited.email && session.user.emailVerified === false)
  await request(admin, 'GET', undefined, member, 403)
  await request(admin, 'POST', original, member, 403)
  console.log('OK reemissão, cadastro com nome e e-mail editados, uso único, senha e perfil de membro')

  const revoked = await issue(owner, original, 201)
  const { id } = await pending(owner)
  await request(accept, 'POST', { token: revoked, ...edited, password: randomUUID() }, null, 409)
  await request(admin, 'DELETE', { id }, member, 403)
  await request(admin, 'DELETE', { id }, owner, 204)
  await request(preview, 'POST', { token: revoked }, null, 410)
  await request(accept, 'POST', { token: revoked, ...original, password: randomUUID() }, null, 410)
  assert.ok(!(await pending(owner)))
  console.log('OK e-mail já cadastrado protegido e revogação exclusiva do proprietário')
} finally {
  try {
    for (const cookie of [owner, member]) {
      if (cookie) await request('/api/auth/sign-out', 'POST', {}, cookie, 200)
    }
  } finally {
    if (scope) cleanup(scope)
  }
}
