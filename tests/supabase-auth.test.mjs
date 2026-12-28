import assert from 'node:assert/strict'
import test from 'node:test'
import { webcrypto, createHash } from 'node:crypto'
import { createAuthClient, SESSION_KEY, VERIFIER_KEY } from '../src/utils/supabase-auth.mjs'

function memoryStorage () {
  const data = new Map()
  return {
    data,
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key)
  }
}

function fakeFetch (handler) {
  const calls = []
  const fetch = async (url, init) => {
    const call = { url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined }
    calls.push(call)
    const { status = 200, body = null } = (await handler(call)) || {}
    return { ok: status >= 200 && status < 300, status, text: async () => (body === null ? '' : JSON.stringify(body)) }
  }
  return { fetch, calls }
}

const URL_ = 'https://project.supabase.co/'
const KEY = 'sb_publishable_test'
const NOW = 1_800_000_000_000

function client (handler, { storage = memoryStorage(), crypto = webcrypto, now = () => NOW } = {}) {
  const { fetch, calls } = fakeFetch(handler)
  return { auth: createAuthClient({ url: URL_, key: KEY, fetch, storage, crypto, now }), calls, storage }
}

const tokens = (suffix = '') => ({ access_token: 'access' + suffix, refresh_token: 'refresh' + suffix, expires_in: 3600, user: { id: 'u1', email: 'ana@example.com' } })

test('an unconfigured client says so and never calls the network', async () => {
  const { fetch, calls } = fakeFetch(() => ({}))
  const auth = createAuthClient({ url: '', key: '', fetch, storage: memoryStorage(), crypto: webcrypto })
  assert.equal(auth.configured, false)
  await assert.rejects(auth.sendEmailCode('a@b.pt'), { code: 'not_configured' })
  assert.equal(calls.length, 0)
})

test('email code: send creates the account if needed, verify stores the session', async () => {
  const { auth, calls, storage } = client(call => call.url.endsWith('/verify') ? { body: tokens() } : {})
  await auth.sendEmailCode('ana@example.com')
  assert.equal(calls[0].url, 'https://project.supabase.co/auth/v1/otp')
  assert.deepEqual(calls[0].body, { email: 'ana@example.com', create_user: true })
  assert.equal(calls[0].headers.apikey, KEY)
  assert.equal(calls[0].headers.Authorization, undefined, 'publishable key is never sent as a bearer token')

  const session = await auth.verifyEmailCode('ana@example.com', '123456')
  assert.deepEqual(calls[1].body, { type: 'email', email: 'ana@example.com', token: '123456' })
  assert.equal(session.expires_at, NOW / 1000 + 3600)
  assert.equal(JSON.parse(storage.getItem(SESSION_KEY)).access_token, 'access')
  assert.equal((await auth.getSession()).user.email, 'ana@example.com')
})

test('a wrong code reports the server error code and stores nothing', async () => {
  const { auth, storage } = client(() => ({ status: 403, body: { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' } }))
  await assert.rejects(auth.verifyEmailCode('ana@example.com', '000000'), { code: 'otp_expired', status: 403 })
  assert.equal(storage.getItem(SESSION_KEY), null)
})

test('network failures are reported as such', async () => {
  const auth = createAuthClient({ url: URL_, key: KEY, fetch: async () => { throw new TypeError('offline') }, storage: memoryStorage(), crypto: webcrypto })
  await assert.rejects(auth.sendEmailCode('a@b.pt'), { code: 'network_error' })
})

test('Google uses PKCE with S256 and exchanges the returned code once', async () => {
  const { auth, calls, storage } = client(() => ({ body: tokens('-google') }))
  const address = new URL(await auth.googleSignInUrl('https://www.huna.pt/caparica'))
  assert.equal(address.origin + address.pathname, 'https://project.supabase.co/auth/v1/authorize')
  assert.equal(address.searchParams.get('provider'), 'google')
  assert.equal(address.searchParams.get('redirect_to'), 'https://www.huna.pt/caparica')
  assert.equal(address.searchParams.get('code_challenge_method'), 's256')
  const verifier = storage.getItem(VERIFIER_KEY)
  assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/)
  const expected = createHash('sha256').update(verifier).digest('base64url')
  assert.equal(address.searchParams.get('code_challenge'), expected)

  await auth.exchangeCode('auth-code')
  assert.equal(calls[0].url, 'https://project.supabase.co/auth/v1/token?grant_type=pkce')
  assert.deepEqual(calls[0].body, { auth_code: 'auth-code', code_verifier: verifier })
  assert.equal(storage.getItem(VERIFIER_KEY), null)
  assert.equal((await auth.getSession()).access_token, 'access-google')
  await assert.rejects(auth.exchangeCode('auth-code'), { code: 'missing_verifier' })
})

test('without crypto.subtle (plain http on a LAN) Google falls back to a plain challenge', async () => {
  const { auth, storage } = client(() => ({}), { crypto: { getRandomValues: array => webcrypto.getRandomValues(array) } })
  const address = new URL(await auth.googleSignInUrl('http://192.168.1.10:8093/caparica'))
  assert.equal(address.searchParams.get('code_challenge_method'), 'plain')
  assert.equal(address.searchParams.get('code_challenge'), storage.getItem(VERIFIER_KEY))
})

test('expiring sessions refresh once even when asked concurrently', async () => {
  const storage = memoryStorage()
  storage.setItem(SESSION_KEY, JSON.stringify({ access_token: 'old', refresh_token: 'r-old', expires_at: NOW / 1000 + 30, user: { id: 'u1' } }))
  const { auth, calls } = client(() => ({ body: tokens('-new') }), { storage })
  const [a, b] = await Promise.all([auth.getSession(), auth.getSession()])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://project.supabase.co/auth/v1/token?grant_type=refresh_token')
  assert.deepEqual(calls[0].body, { refresh_token: 'r-old' })
  assert.equal(a.access_token, 'access-new')
  assert.equal(b.access_token, 'access-new')
})

test('a rejected refresh ends the session; a network failure keeps it', async () => {
  const expired = JSON.stringify({ access_token: 'old', refresh_token: 'r-old', expires_at: NOW / 1000 - 10 })
  const storage = memoryStorage()
  storage.setItem(SESSION_KEY, expired)
  const rejected = client(() => ({ status: 400, body: { error_code: 'refresh_token_not_found' } }), { storage })
  assert.equal(await rejected.auth.getSession(), null)
  assert.equal(storage.getItem(SESSION_KEY), null)

  const offlineStorage = memoryStorage()
  offlineStorage.setItem(SESSION_KEY, expired)
  const offline = createAuthClient({ url: URL_, key: KEY, fetch: async () => { throw new Error('offline') }, storage: offlineStorage, crypto: webcrypto, now: () => NOW })
  await assert.rejects(offline.getSession(), { code: 'network_error' })
  assert.equal(offlineStorage.getItem(SESSION_KEY), expired)
})

test('database calls carry the user token; without a session they are refused locally', async () => {
  const storage = memoryStorage()
  const { auth, calls } = client(call => ({ body: call.url.includes('/rpc/') ? { member: { status: 'active' }, invitation: 'none' } : [] }), { storage })
  await assert.rejects(auth.rpc('register_member', {}), { code: 'not_signed_in' })
  assert.equal(calls.length, 0)

  storage.setItem(SESSION_KEY, JSON.stringify({ access_token: 'user-token', refresh_token: 'r', expires_at: NOW / 1000 + 3600 }))
  await auth.rpc('register_member', { p_first_name: 'Ana' })
  await auth.select('members', 'select=*&id=eq.u1')
  assert.equal(calls[0].url, 'https://project.supabase.co/rest/v1/rpc/register_member')
  assert.deepEqual(calls[0].body, { p_first_name: 'Ana' })
  assert.equal(calls[0].headers.Authorization, 'Bearer user-token')
  assert.equal(calls[1].url, 'https://project.supabase.co/rest/v1/members?select=*&id=eq.u1')
  assert.equal(calls[1].method, 'GET')
})

test('server functions get the user token and report their own error codes', async () => {
  const storage = memoryStorage()
  storage.setItem(SESSION_KEY, JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: NOW / 1000 + 3600 }))
  const { auth, calls } = client(() => ({ status: 502, body: { code: 'send_failed', message: 'send_failed' } }), { storage })
  await assert.rejects(auth.invoke('request-member-info', { member: 'd' }), { code: 'send_failed', status: 502 })
  assert.equal(calls[0].url, 'https://project.supabase.co/functions/v1/request-member-info')
  assert.equal(calls[0].method, 'POST')
  assert.deepEqual(calls[0].body, { member: 'd' })
  assert.equal(calls[0].headers.Authorization, 'Bearer t')
})

test('database errors keep the message raised by the function', async () => {
  const storage = memoryStorage()
  storage.setItem(SESSION_KEY, JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: NOW / 1000 + 3600 }))
  const { auth } = client(() => ({ status: 403, body: { code: '42501', message: 'not_allowed' } }), { storage })
  await assert.rejects(auth.rpc('approve_member', {}), { message: 'not_allowed', code: '42501', status: 403 })
})

test('sign-out clears the local session even if the server call fails', async () => {
  const storage = memoryStorage()
  storage.setItem(SESSION_KEY, JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: NOW / 1000 + 3600 }))
  const { auth, calls } = client(() => ({ status: 500 }), { storage })
  await auth.signOut()
  assert.equal(storage.getItem(SESSION_KEY), null)
  assert.equal(calls[0].url, 'https://project.supabase.co/auth/v1/logout')
  assert.equal(calls[0].headers.Authorization, 'Bearer t')
  assert.equal(await auth.getSession(), null)
})

test('the camera list request carries the user token and the publishable key', async () => {
  const storage = memoryStorage()
  const { auth } = client(() => ({}), { storage })
  await assert.rejects(auth.restRequest('cameras', 'select=*'), { code: 'not_signed_in' })
  storage.setItem(SESSION_KEY, JSON.stringify({ access_token: 'user-token', refresh_token: 'r', expires_at: NOW / 1000 + 3600 }))
  assert.deepEqual(await auth.restRequest('cameras', 'select=anchor&enabled=is.true'), {
    url: 'https://project.supabase.co/rest/v1/cameras?select=anchor&enabled=is.true',
    headers: { apikey: KEY, Authorization: 'Bearer user-token' }
  })
})

test('a call bound to a member is refused under anyone else, and can outlive the page', async () => {
  const storage = memoryStorage()
  storage.setItem(SESSION_KEY, JSON.stringify({ ...tokens(), expires_at: NOW / 1000 + 3600 }))
  const inits = []
  const auth = createAuthClient({
    url: URL_, key: KEY, storage, crypto: webcrypto, now: () => NOW,
    fetch: async (url, init) => { inits.push(init); return { ok: true, status: 204, text: async () => '' } }
  })
  await assert.rejects(auth.rpc('record_member_event', {}, { userId: 'other' }), { code: 'session_changed' })
  assert.equal(inits.length, 0)
  await auth.rpc('record_member_event', {}, { userId: 'u1', keepalive: true })
  await auth.rpc('record_member_event', {})
  assert.equal(inits[0].keepalive, true)
  assert.equal('keepalive' in inits[1], false)
})
