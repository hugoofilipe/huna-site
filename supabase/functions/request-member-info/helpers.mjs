// Plain JavaScript without Deno APIs, so `npm test` can import it in Node.

const ALLOWED_ORIGINS = ['https://huna.pt', 'https://www.huna.pt', 'https://2021.huna.pt', 'http://localhost:8080']

export function corsHeaders (origin) {
  const headers = { Vary: 'Origin' }
  if (ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
    headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type'
  }
  return headers
}

export function escapeHtml (value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  return String(value).replace(/[&<>"']/g, character => entities[character])
}

export function infoRequestEmail (firstName, siteUrl) {
  const link = siteUrl.replace(/\/+$/, '') + '/caparica'
  const name = String(firstName).replace(/\s+/g, ' ').trim()
  const text = `Olá ${name},

Recebemos o teu pedido de acesso às câmaras da Caparica. Antes de o aprovarmos, queremos conhecer-te um pouco melhor.

Responder às perguntas: ${link}
Entra com este mesmo email.

Alternativa: se conheces alguém que já tem acesso, pede-lhe um link de convite para este email. Ficas com acesso de imediato.

Obrigado,
Huna
`
  const html = `<!DOCTYPE html>
<html lang="pt-PT">
<body style="margin:0;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:24px;color:#1d1d1d">
<p>Olá ${escapeHtml(name)},</p>
<p>Recebemos o teu pedido de acesso às câmaras da Caparica. Antes de o aprovarmos, queremos conhecer-te um pouco melhor.</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;border-radius:4px;background:#00704A;color:#ffffff;font-weight:bold;text-decoration:none">Responder às perguntas</a><br>
Entra com este mesmo email.</p>
<p><strong>Alternativa:</strong> se conheces alguém que já tem acesso, pede-lhe um link de convite para este email. Ficas com acesso de imediato.</p>
<p>Obrigado,<br>Huna</p>
</body>
</html>
`
  return { subject: 'Huna: precisamos de mais alguma informação', text, html }
}

// The database functions raise their code as the message. Anything else stays
// generic, so internal details never reach the browser.
const DATABASE_CODES = ['not_allowed', 'not_pending', 'already_requested', 'request_in_progress']

export function databaseError (status, body) {
  const message = body && body.message
  if (DATABASE_CODES.includes(message)) return { status, code: message }
  if (status === 401) return { status, code: 'not_signed_in' }
  return { status: 502, code: 'request_failed' }
}
