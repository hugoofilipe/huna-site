import assert from 'node:assert/strict'
import test from 'node:test'
import * as access from '../src/utils/camera-access.mjs'
import * as memberDetails from '../src/utils/member-details.mjs'
import { loadComponent } from './helpers/load-component.mjs'

const { INVITATION_KEY, RETURN_HASH_KEY, errorMessage, invitationLink, invitationState, namesFromUser, resolveAccess, sessionUserId } = access

function memoryStorage (initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key)
  }
}

const member = (overrides = {}) => ({ id: 'u1', first_name: 'Ana', last_name: 'Silva', email: 'ana@example.com', status: 'pending', is_admin: false, ...overrides })

function fakeClient ({ session = { access_token: 'a.b.c', user: { id: 'u1', email: 'ana@example.com', user_metadata: {} } }, rows = [], details = [], register } = {}) {
  const calls = []
  return {
    calls,
    configured: true,
    session,
    async getSession () { calls.push(['getSession']); return this.session },
    async select (table, query) {
      calls.push(['select', table, query])
      if (table !== 'member_details') return rows
      if (this.detailsError) throw this.detailsError
      return details
    },
    async rpc (name, args) {
      calls.push(['rpc', name, args])
      return register ? register(args) : { member: member({ first_name: args.p_first_name, last_name: args.p_last_name }), invitation: 'none' }
    },
    async exchangeCode (code) { calls.push(['exchangeCode', code]) },
    async sendEmailCode (email) { calls.push(['sendEmailCode', email]) },
    async verifyEmailCode (email, code) { calls.push(['verifyEmailCode', email, code]) },
    async googleSignInUrl (redirect) { calls.push(['googleSignInUrl', redirect]); return 'https://project.supabase.co/auth/v1/authorize?x' },
    async signOut () { calls.push(['signOut']); this.session = null }
  }
}

test('names come from Google parts, or are split from the full name', () => {
  assert.deepEqual(namesFromUser({ user_metadata: { given_name: 'Ana', family_name: 'Maria Silva', full_name: 'x' } }), { firstName: 'Ana', lastName: 'Maria Silva' })
  assert.deepEqual(namesFromUser({ user_metadata: { full_name: '  Ana  Maria Silva ' } }), { firstName: 'Ana', lastName: 'Maria Silva' })
  assert.deepEqual(namesFromUser({ user_metadata: {} }), { firstName: '', lastName: '' })
  assert.deepEqual(namesFromUser(null), { firstName: '', lastName: '' })
})

test('the user id falls back to the token subject', () => {
  const payload = Buffer.from(JSON.stringify({ sub: 'from-token' })).toString('base64url')
  assert.equal(sessionUserId({ user: { id: 'u1' }, access_token: 'x' }), 'u1')
  assert.equal(sessionUserId({ access_token: 'h.' + payload + '.s' }), 'from-token')
  assert.equal(sessionUserId({ access_token: 'garbage' }), null)
})

test('access states: signed out, profile needed, pending, active', async () => {
  assert.deepEqual(await resolveAccess(fakeClient({ session: null })), { state: 'signed-out' })
  const fresh = fakeClient()
  assert.equal((await resolveAccess(fresh)).state, 'profile')
  assert.deepEqual(fresh.calls[1], ['select', 'members', 'select=*&id=eq.u1'])
  assert.equal((await resolveAccess(fakeClient({ rows: [member()] }))).state, 'pending')
  const active = await resolveAccess(fakeClient({ rows: [member({ status: 'active' })] }), 'token')
  assert.equal(active.state, 'active')
  assert.equal(active.invitationResult, 'none', 'an active member never spends an invitation')
})

test('a pending member with an invitation link is activated by it', async () => {
  const client = fakeClient({ rows: [member()], register: () => ({ member: member({ status: 'active', invited_by: 'b' }), invitation: 'accepted' }) })
  const result = await resolveAccess(client, 'tok')
  assert.deepEqual(client.calls[2], ['rpc', 'register_member', { p_first_name: 'Ana', p_last_name: 'Silva', p_invitation: 'tok' }])
  assert.equal(result.state, 'active')
  assert.equal(result.invitationResult, 'accepted')
})

test('invitation helpers', () => {
  assert.equal(invitationLink('https://www.huna.pt', 'ab12'), 'https://www.huna.pt/caparica?convite=ab12')
  const now = Date.parse('2026-12-21T12:00:00Z')
  assert.equal(invitationState({ accepted_at: 'x', expires_at: '2020-01-01' }, now), 'accepted')
  assert.equal(invitationState({ revoked_at: 'x', expires_at: '2030-01-01' }, now), 'cancelled')
  assert.equal(invitationState({ expires_at: '2026-12-21T11:59:59Z' }, now), 'expired')
  assert.equal(invitationState({ expires_at: '2026-12-22T00:00:00Z' }, now), 'open')
})

test('errors become Portuguese messages for server codes and function messages', () => {
  assert.match(errorMessage({ code: 'otp_expired' }), /código expirou/)
  assert.match(errorMessage({ code: '42501', message: 'not_allowed' }), /permissão/)
  assert.match(errorMessage({ code: 'whatever' }), /Ocorreu um erro/)
})

function gate ({ client = fakeClient(), route = { path: '/caparica', query: {}, hash: '' }, local = {}, session = {} } = {}) {
  const window = {
    localStorage: memoryStorage(local),
    sessionStorage: memoryStorage(session),
    location: { origin: 'https://www.huna.pt', assigned: null, assign (url) { this.assigned = url } }
  }
  const options = loadComponent('src/components/AccessGate.vue', {
    ...access,
    ...memberDetails,
    authClient: () => client,
    window,
    setInterval: () => 1,
    clearInterval: () => {}
  })
  const replaced = []
  const pushed = []
  const self = {
    $route: route,
    $router: {
      replace: async location => { replaced.push(location) },
      push: async path => { pushed.push(path) }
    }
  }
  Object.assign(self, options.data.call(self))
  for (const [name, fn] of Object.entries(options.methods)) self[name] = fn.bind(self)
  for (const [name, fn] of Object.entries(options.computed)) Object.defineProperty(self, name, { get: fn.bind(self) })
  return { self, client, window, replaced, pushed, options }
}

test('the gate shows a setup message while Supabase is not configured', async () => {
  const { self, client } = gate({ client: { ...fakeClient(), configured: false } })
  await self.start()
  assert.equal(self.state, 'unconfigured')
  assert.equal(client.calls.length, 0)
})

test('an invitation link is kept for sign-in and removed from the address, keeping the camera hash', async () => {
  const { self, window, replaced } = gate({
    client: fakeClient({ session: null }),
    route: { path: '/caparica', query: { convite: 'tok', other: '1' }, hash: '#praia' }
  })
  await self.start()
  assert.equal(window.localStorage.getItem(INVITATION_KEY), 'tok')
  assert.deepEqual(JSON.parse(JSON.stringify(replaced)), [{ path: '/caparica', query: { other: '1' }, hash: '#praia' }])
  assert.equal(self.state, 'signed-out')
  assert.equal(self.hasInvitation, true)
})

test('returning from Google exchanges the code, restores the camera and asks for missing names', async () => {
  const client = fakeClient({ session: { access_token: 'a', user: { id: 'u1', email: 'ana@example.com', user_metadata: { full_name: 'Ana Silva' } } } })
  const { self, window, replaced } = gate({
    client,
    route: { path: '/caparica', query: { code: 'xyz' }, hash: '' },
    session: { [RETURN_HASH_KEY]: '#praia' }
  })
  await self.start()
  assert.deepEqual(client.calls[0], ['exchangeCode', 'xyz'])
  assert.deepEqual(JSON.parse(JSON.stringify(replaced)), [{ path: '/caparica', query: {}, hash: '#praia' }])
  assert.equal(window.sessionStorage.getItem(RETURN_HASH_KEY), null)
  assert.equal(self.state, 'profile')
  assert.equal(self.firstName, 'Ana')
  assert.equal(self.lastName, 'Silva')
  assert.equal(self.account.email, 'ana@example.com')
})

test('a cancelled Google sign-in shows why', async () => {
  const { self } = gate({ client: fakeClient({ session: null }), route: { path: '/caparica', query: { error: 'access_denied', error_description: 'x' }, hash: '' } })
  await self.start()
  assert.equal(self.state, 'signed-out')
  assert.match(self.error, /cancelada/)
})

test('Google sign-in remembers the camera and returns to the same page', async () => {
  const { self, client, window } = gate({ route: { path: '/caparica', query: {}, hash: '#praia' } })
  await self.signInWithGoogle()
  assert.deepEqual(client.calls[0], ['googleSignInUrl', 'https://www.huna.pt/caparica'])
  assert.equal(window.sessionStorage.getItem(RETURN_HASH_KEY), '#praia')
  assert.equal(window.location.assigned, 'https://project.supabase.co/auth/v1/authorize?x')
})

test('email sign-in: send a code to the normalized address, then verify it', async () => {
  const client = fakeClient()
  const { self } = gate({ client })
  self.email = ' Ana@Example.com '
  assert.equal(self.emailValid, true)
  await self.sendCode()
  assert.deepEqual(client.calls[0], ['sendEmailCode', 'ana@example.com'])
  assert.equal(self.codeSent, true)
  assert.equal(self.resendIn, 60)
  self.code = '12345'
  assert.equal(self.codeValid, false)
  self.code = ' 123456 '
  await self.verifyCode()
  assert.deepEqual(client.calls[1], ['verifyEmailCode', 'ana@example.com', '123456'])
  assert.equal(self.state, 'profile')
  assert.equal(self.codeSent, false)
})

test('a new profile with a valid invitation goes straight to the cameras', async () => {
  const client = fakeClient({ register: args => ({ member: member({ status: 'active', first_name: args.p_first_name }), invitation: 'accepted' }) })
  const { self, window } = gate({ client, local: { [INVITATION_KEY]: 'tok' } })
  await self.start()
  assert.equal(self.state, 'profile')
  self.firstName = ' Ana '
  self.lastName = ''
  assert.equal(self.profileValid, false)
  self.lastName = 'Silva'
  await self.saveProfile()
  assert.deepEqual(client.calls.at(-1), ['rpc', 'register_member', { p_first_name: 'Ana', p_last_name: 'Silva', p_invitation: 'tok' }])
  assert.equal(self.state, 'active')
  assert.equal(self.account.member.status, 'active')
  assert.equal(window.localStorage.getItem(INVITATION_KEY), null)
})

test('without a valid invitation the request waits for approval and says why', async () => {
  const client = fakeClient({ rows: [member()], register: () => ({ member: member(), invitation: 'invalid' }) })
  const { self, window } = gate({ client, local: { [INVITATION_KEY]: 'used' } })
  await self.start()
  assert.equal(self.state, 'pending')
  assert.match(self.notice, /convite não é válido/)
  assert.equal(window.localStorage.getItem(INVITATION_KEY), null)
})

test('a failed check offers a retry instead of opening the cameras', async () => {
  const client = fakeClient()
  client.select = async () => { const error = new Error('network_error'); error.code = 'network_error'; throw error }
  const { self } = gate({ client })
  await self.start()
  assert.equal(self.state, 'error')
  assert.match(self.error, /Sem ligação/)
})

test('signing out from the members page returns to the camera sign-in', async () => {
  const client = fakeClient({ rows: [member({ status: 'active' })] })
  const { self, pushed } = gate({ client, route: { path: '/membros', query: {}, hash: '' } })
  await self.start()
  assert.equal(self.state, 'active')
  await self.account.signOut()
  assert.equal(self.state, 'signed-out')
  assert.equal(self.account.member, null)
  assert.deepEqual(pushed, ['/caparica'])
})

const asked = { member_id: 'u1', requested_at: '2026-12-27T10:00:00Z', answered_at: null, answers_updated_at: null }
const answered = { ...asked, answered_at: '2026-12-27T11:00:00Z', answers_updated_at: '2026-12-27T11:00:00Z' }

test('pending people get their own details; others never ask for them', async () => {
  const client = fakeClient({ rows: [member()], details: [asked] })
  assert.equal((await resolveAccess(client)).details, asked)
  assert.deepEqual(client.calls.at(-1), ['select', 'member_details', 'select=*&member_id=eq.u1'])
  const active = fakeClient({ rows: [member({ status: 'active' })] })
  await resolveAccess(active)
  assert.ok(!active.calls.some(call => call[1] === 'member_details'))
})

test('the questions stay closed until opened, unless an admin asked', async () => {
  const quiet = gate({ client: fakeClient({ rows: [member()] }) }).self
  await quiet.start()
  assert.equal(quiet.state, 'pending')
  assert.equal(quiet.detailsOpen, false)
  assert.equal(quiet.detailsRequested, false)

  const { self } = gate({ client: fakeClient({ rows: [member()], details: [asked] }) })
  await self.start()
  assert.equal(self.detailsOpen, true)
  assert.equal(self.detailsRequested, true)
  self.detailsSaved(answered)
  assert.equal(self.detailsOpen, false)
  assert.equal(self.detailsRequested, false)
  assert.equal(self.detailsAnswered, true)
})

test('checking again keeps the pending screen and shows a new request', async () => {
  const details = []
  const client = fakeClient({ rows: [member()], details })
  const { self } = gate({ client })
  await self.start()
  self.detailsOpen = true
  const states = []
  const select = client.select
  client.select = function (...args) { states.push(self.state); return select.apply(this, args) }
  details.push(asked)
  await self.checkAgain()
  assert.deepEqual([...new Set(states)], ['pending'], 'the form is never taken off the screen')
  assert.equal(self.detailsRequested, true)
  assert.equal(self.detailsOpen, true)

  client.select = async () => { const error = new Error('network_error'); error.code = 'network_error'; throw error }
  await self.checkAgain()
  assert.equal(self.state, 'pending')
  assert.match(self.error, /Sem ligação/)
  assert.equal(self.detailsOpen, true)
})

test('details that cannot be loaded do not block the pending screen or offer an empty form', async () => {
  const client = fakeClient({ rows: [member()] })
  client.detailsError = new Error('boom')
  const { self } = gate({ client })
  await self.start()
  assert.equal(self.state, 'pending')
  assert.equal(self.detailsFailed, true)
  client.detailsError = null
  await self.checkAgain()
  assert.equal(self.detailsFailed, false)
})

test('signing out forgets the details', async () => {
  const { self } = gate({ client: fakeClient({ rows: [member()], details: [asked] }) })
  await self.start()
  await self.signOut()
  assert.equal(self.details, null)
  assert.equal(self.detailsOpen, false)
})
