// Emails a pending person asking for more details. The database decides, from
// the caller's own session, whether they are an admin and may ask now.
import nodemailer from 'npm:nodemailer@10.6.1'
import { corsHeaders, databaseError, infoRequestEmail } from './helpers.mjs'

const STEP_TIMEOUT = 8000
// Well below the 2 minutes the database blocks a second attempt for.
const SEND_TIMEOUT = 30000

class RequestError extends Error {
  constructor (public status: number, public code: string) {
    super(code)
  }
}

class SendError extends Error {
  constructor (public code: string) {
    super(code)
  }
}

async function rpc (req: Request, name: string, args: Record<string, unknown>) {
  const response = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: {
      Authorization: req.headers.get('Authorization') || '',
      apikey: req.headers.get('apikey') || '',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000)
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const { status, code } = databaseError(response.status, body)
    throw new RequestError(status, code)
  }
  return body
}

async function sendEmail (to: string, firstName: string) {
  const user = Deno.env.get('SMTP_USER') || ''
  const pass = Deno.env.get('SMTP_PASSWORD')
  const transport = nodemailer.createTransport({
    host: Deno.env.get('SMTP_HOST'),
    port: Number(Deno.env.get('SMTP_PORT') || 465),
    secure: Deno.env.get('SMTP_SECURE') !== 'false',
    // Local Mailpit has no sign-in.
    auth: pass ? { user, pass } : undefined,
    dnsTimeout: STEP_TIMEOUT,
    connectionTimeout: STEP_TIMEOUT,
    greetingTimeout: STEP_TIMEOUT,
    socketTimeout: STEP_TIMEOUT
  })
  let timer
  try {
    const info = await Promise.race([
      transport.sendMail({
        from: { name: 'Huna', address: user },
        to: { name: '', address: to },
        bcc: user,
        ...infoRequestEmail(firstName, Deno.env.get('SITE_URL') || '')
      }),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new SendError('send_timeout')), SEND_TIMEOUT)
      })
    ])
    // Sending also succeeds when only the Bcc copy was accepted.
    if (info.rejected.some((address: string) => address !== user)) throw new SendError('recipient_rejected')
  } finally {
    clearTimeout(timer)
    transport.close()
  }
}

async function requestInfo (req: Request) {
  if (!req.headers.get('Authorization')) throw new RequestError(401, 'not_signed_in')
  const body = await req.json().catch(() => null)
  const member = body && body.member
  if (typeof member !== 'string' || !/^[0-9a-f-]{36}$/i.test(member)) throw new RequestError(400, 'request_failed')
  if (['SMTP_HOST', 'SMTP_USER', 'SITE_URL'].some(name => !Deno.env.get(name))) {
    console.error('Missing SMTP_HOST, SMTP_USER or SITE_URL')
    throw new RequestError(500, 'send_failed')
  }

  const request = await rpc(req, 'begin_member_info_request', { p_member: member })
  try {
    await sendEmail(request.email, request.first_name)
  } catch (error) {
    // The server's reply can include the address, so log only the codes.
    const { code, responseCode } = error as { code?: string, responseCode?: number }
    console.error('Email not sent:', code || (error as Error).name, responseCode || '')
    throw new RequestError(502, 'send_failed')
  }

  const confirm = () => rpc(req, 'confirm_member_info_request', { p_member: member, p_started_at: request.started_at })
  try {
    await confirm().catch(confirm)
  } catch {
    console.error('Email sent but not recorded')
    throw new RequestError(502, 'sent_not_recorded')
  }
}

Deno.serve(async req => {
  const headers = corsHeaders(req.headers.get('Origin'))
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  try {
    if (req.method !== 'POST') throw new RequestError(405, 'request_failed')
    await requestInfo(req)
    return Response.json({ sent: true }, { headers })
  } catch (error) {
    const { status, code } = error instanceof RequestError ? error : new RequestError(502, 'request_failed')
    return Response.json({ code, message: code }, { status, headers })
  }
})
