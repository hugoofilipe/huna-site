import assert from 'node:assert/strict'
import test from 'node:test'
import { corsHeaders, databaseError, escapeHtml, infoRequestEmail } from '../supabase/functions/request-member-info/helpers.mjs'

test('the information request links to the configured site, in text and HTML', () => {
  const { subject, text, html } = infoRequestEmail('Ana', 'https://huna.pt/')
  assert.equal(subject, 'Huna: precisamos de mais alguma informação')
  assert.match(text, /^Olá Ana,\n/)
  assert.match(text, /Responder às perguntas: https:\/\/huna\.pt\/caparica\n/)
  assert.match(html, /<a href="https:\/\/huna\.pt\/caparica"/)
  for (const body of [text, html]) {
    assert.match(body, /Entra com este mesmo email/)
    assert.match(body, /link de convite/)
  }
})

test('names cannot add HTML or extra lines to the email', () => {
  const { text, html } = infoRequestEmail('<b>"Ana"</b>\n& \'Rui\'', 'https://huna.pt')
  assert.match(html, /Olá &lt;b&gt;&quot;Ana&quot;&lt;\/b&gt; &amp; &#39;Rui&#39;,/)
  assert.doesNotMatch(html, /<b>/)
  assert.match(text, /^Olá <b>"Ana"<\/b> & 'Rui',\n/)
  assert.equal(escapeHtml('a<b'), 'a&lt;b')
})

test('only the Huna sites and the local dev server may call the function from a browser', () => {
  for (const origin of ['https://huna.pt', 'https://www.huna.pt', 'https://2021.huna.pt', 'http://localhost:8080']) {
    assert.equal(corsHeaders(origin)['Access-Control-Allow-Origin'], origin)
  }
  for (const origin of ['https://huna.pt.example.com', 'http://huna.pt', 'null', null]) {
    assert.deepEqual(corsHeaders(origin), { Vary: 'Origin' })
  }
})

test('database refusals keep their code; anything else stays generic', () => {
  assert.deepEqual(databaseError(403, { code: '42501', message: 'not_allowed' }), { status: 403, code: 'not_allowed' })
  assert.deepEqual(databaseError(400, { code: '55000', message: 'already_requested' }), { status: 400, code: 'already_requested' })
  assert.deepEqual(databaseError(401, { code: 'PGRST303', message: 'JWT expired' }), { status: 401, code: 'not_signed_in' })
  assert.deepEqual(databaseError(500, { message: 'relation "x" does not exist' }), { status: 502, code: 'request_failed' })
  assert.deepEqual(databaseError(502, null), { status: 502, code: 'request_failed' })
})
