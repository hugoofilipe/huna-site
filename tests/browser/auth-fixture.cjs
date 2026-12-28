// Stand-in for the Supabase endpoints the camera sign-in uses, so browser
// checks run without a real account. The build must have src/config/auth.mjs
// filled in (any project URL); requests to it are answered here.
const fs = require('node:fs')
const path = require('node:path')

const SESSION_KEY = 'huna-auth-session'
const member = { id: 'review-user', first_name: 'Review', last_name: 'User', email: 'review@example.com', status: 'active', is_admin: false }
const session = { access_token: 'review.token.sig', refresh_token: 'review-refresh', expires_in: 3600, user: { id: member.id, email: member.email, user_metadata: {} } }
const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }

function configuredSupabaseUrl () {
  const source = fs.readFileSync(path.resolve(__dirname, '../../src/config/auth.mjs'), 'utf8')
  const match = /supabaseUrl:\s*'([^']*)'/.exec(source)
  if (!match || !match[1]) throw new Error('Fill in src/config/auth.mjs and rebuild before running browser checks')
  return match[1].replace(/\/+$/, '')
}

// Returns { status, body } for a request path such as /rest/v1/members?...
function respond (method, pathname) {
  if (method === 'OPTIONS') return { status: 204, body: '' }
  if (pathname === '/auth/v1/otp' || pathname === '/auth/v1/logout') return { status: 200, body: '{}' }
  if (pathname === '/auth/v1/verify' || pathname === '/auth/v1/token') return { status: 200, body: JSON.stringify(session) }
  if (pathname === '/rest/v1/members') return { status: 200, body: JSON.stringify([member]) }
  if (pathname === '/rest/v1/member_details') return { status: 200, body: '[]' }
  if (pathname === '/functions/v1/request-member-info') return { status: 200, body: JSON.stringify({ sent: true }) }
  if (pathname === '/rest/v1/rpc/register_member') return { status: 200, body: JSON.stringify({ member, invitation: 'none' }) }
  return { status: 404, body: '{}' }
}

async function routeSupabase (context) {
  await context.route(url => /\/(auth|rest|functions)\/v1\//.test(url.pathname), route => {
    const { status, body } = respond(route.request().method(), new URL(route.request().url()).pathname)
    return route.fulfill({ status, body, contentType: 'application/json', headers: corsHeaders })
  })
}

// Serves the camera list the page reads from Supabase; cameras() may be async.
async function routeCameras (context, cameras) {
  await context.route(url => url.pathname === '/rest/v1/cameras', async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders })
    return route.fulfill({ status: 200, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify(await cameras()) })
  })
}

// A signed-in, approved member, before any page script runs.
async function signIn (context) {
  const stored = JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) + 86400 })
  await context.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value)
  }, [SESSION_KEY, stored])
}

// Signs in through the email-code form on the current page.
async function signInWithEmail (page) {
  await page.getByLabel('Email').fill(member.email)
  await page.getByRole('button', { name: 'Continuar com email' }).click()
  await page.getByLabel('Código').fill('123456')
  await page.getByRole('button', { name: 'Entrar' }).click()
}

module.exports = { configuredSupabaseUrl, corsHeaders, respond, routeCameras, routeSupabase, signIn, signInWithEmail }
