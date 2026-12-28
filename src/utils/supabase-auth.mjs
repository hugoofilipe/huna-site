// Minimal Supabase Auth (GoTrue) and PostgREST client for the camera sign-in.
// The official SDK targets newer bundlers than this Quasar 1 / webpack 4 app,
// so this covers only what the app uses: email codes, Google with PKCE,
// session refresh and calls to the database and server functions.

import { sessionUserId } from './camera-access.mjs'

export const SESSION_KEY = 'huna-auth-session'
export const VERIFIER_KEY = 'huna-auth-pkce-verifier'
const REFRESH_MARGIN_SECONDS = 60

export class AuthError extends Error {
  constructor (message, { code = '', status = 0 } = {}) {
    super(message)
    this.name = 'AuthError'
    this.code = code
    this.status = status
  }
}

function base64Url (bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function readJson (storage, key) {
  try {
    const raw = storage && storage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch (error) {
    return null
  }
}

function errorFromBody (body, status) {
  const code = (body && (body.error_code || body.code || body.error)) || ''
  const message = (body && (body.message || body.msg || body.error_description || body.error)) || 'request_failed'
  return new AuthError(String(message), { code: String(code), status })
}

export function createAuthClient ({ url, key, fetch: fetchImpl, storage, crypto: cryptoImpl, now = () => Date.now() }) {
  const baseUrl = (url || '').replace(/\/+$/, '')
  const configured = !!(baseUrl && key)
  let refreshing = null

  async function request (path, { method = 'GET', body, token, headers = {}, keepalive = false } = {}) {
    if (!configured) throw new AuthError('not_configured', { code: 'not_configured' })
    let response
    try {
      response = await fetchImpl(baseUrl + path, {
        method,
        cache: 'no-store',
        ...(keepalive ? { keepalive } : {}),
        headers: {
          apikey: key,
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...headers
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    } catch (error) {
      throw new AuthError('network_error', { code: 'network_error' })
    }
    const text = await response.text()
    let data = null
    if (text) {
      try { data = JSON.parse(text) } catch (error) { data = null }
    }
    if (!response.ok) throw errorFromBody(data, response.status)
    return data
  }

  function loadSession () {
    const session = readJson(storage, SESSION_KEY)
    return session && session.access_token && session.refresh_token ? session : null
  }

  function saveSession (data) {
    if (!data || !data.access_token || !data.refresh_token) throw new AuthError('invalid_session', { code: 'invalid_session' })
    const nowSeconds = Math.floor(now() / 1000)
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || nowSeconds + (data.expires_in || 3600),
      user: data.user || null
    }
    storage.setItem(SESSION_KEY, JSON.stringify(session))
    return session
  }

  function clearSession () {
    storage.removeItem(SESSION_KEY)
  }

  async function refresh (session) {
    if (!refreshing) {
      refreshing = request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: { refresh_token: session.refresh_token }
      }).then(saveSession, error => {
        // A rejected refresh token means the session is over; a network
        // failure keeps it for the next attempt.
        if (error.status >= 400 && error.status < 500) clearSession()
        throw error
      }).finally(() => { refreshing = null })
    }
    return refreshing
  }

  async function getSession () {
    const session = loadSession()
    if (!session) return null
    if (session.expires_at - REFRESH_MARGIN_SECONDS > now() / 1000) return session
    try {
      return await refresh(session)
    } catch (error) {
      if (error.status >= 400 && error.status < 500) return null
      throw error
    }
  }

  // With userId, refuses to act for anyone else: another member may have
  // signed in since the caller's data was collected.
  async function authorizedToken (userId) {
    const session = await getSession()
    if (!session) throw new AuthError('not_signed_in', { code: 'not_signed_in', status: 401 })
    if (userId && sessionUserId(session) !== userId) throw new AuthError('session_changed', { code: 'session_changed' })
    return session.access_token
  }

  return {
    configured,

    getSession,

    async sendEmailCode (email) {
      await request('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } })
    },

    async verifyEmailCode (email, code) {
      const data = await request('/auth/v1/verify', { method: 'POST', body: { type: 'email', email, token: code } })
      return saveSession(data)
    },

    // Returns the address to send the browser to. The verifier stays in
    // storage until the code comes back to exchangeCode().
    async googleSignInUrl (redirectTo) {
      if (!configured) throw new AuthError('not_configured', { code: 'not_configured' })
      const verifier = base64Url(cryptoImpl.getRandomValues(new Uint8Array(48)))
      let challenge = verifier
      let method = 'plain'
      // crypto.subtle only exists on https and localhost.
      if (cryptoImpl.subtle) {
        const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
        challenge = base64Url(new Uint8Array(digest))
        method = 's256'
      }
      storage.setItem(VERIFIER_KEY, verifier)
      const params = new URLSearchParams({
        provider: 'google',
        redirect_to: redirectTo,
        code_challenge: challenge,
        code_challenge_method: method
      })
      return baseUrl + '/auth/v1/authorize?' + params.toString()
    },

    async exchangeCode (code) {
      const verifier = storage.getItem(VERIFIER_KEY)
      storage.removeItem(VERIFIER_KEY)
      if (!verifier) throw new AuthError('missing_verifier', { code: 'missing_verifier' })
      const data = await request('/auth/v1/token?grant_type=pkce', {
        method: 'POST',
        body: { auth_code: code, code_verifier: verifier }
      })
      return saveSession(data)
    },

    async signOut () {
      const session = loadSession()
      clearSession()
      if (!session) return
      try {
        await request('/auth/v1/logout', { method: 'POST', token: session.access_token })
      } catch (error) {
        // The local session is already gone; the server one expires by itself.
      }
    },

    // keepalive lets a call made while the page closes still arrive.
    async rpc (name, args = {}, { userId, keepalive } = {}) {
      const token = await authorizedToken(userId)
      return request('/rest/v1/rpc/' + encodeURIComponent(name), { method: 'POST', body: args, token, keepalive })
    },

    // Server functions in supabase/functions.
    async invoke (name, body = {}) {
      const token = await authorizedToken()
      return request('/functions/v1/' + encodeURIComponent(name), { method: 'POST', body, token })
    },

    // For callers that run the fetch themselves (the camera list loader).
    async restRequest (table, query) {
      const token = await authorizedToken()
      return {
        url: baseUrl + '/rest/v1/' + encodeURIComponent(table) + '?' + query,
        headers: { apikey: key, Authorization: 'Bearer ' + token }
      }
    },

    async select (table, query) {
      const token = await authorizedToken()
      return request('/rest/v1/' + encodeURIComponent(table) + '?' + query, { token })
    }
  }
}
