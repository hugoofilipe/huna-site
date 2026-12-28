import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as access from '../src/utils/camera-access.mjs'
import * as memberDetails from '../src/utils/member-details.mjs'
import { loadComponent } from './helpers/load-component.mjs'

const { PURPOSES, RELATIONS, SOURCES, answerList, awaitingAnswer, canRequestInfo, detailsArgs, detailsErrors, detailsForm, normalizeInstagram, normalizePhone } = memberDetails

const plain = value => JSON.parse(JSON.stringify(value))
const valid = (extra = {}) => ({ ...detailsForm(null), source: 'google', relation: 'regular', purposes: ['surf'], ...extra })

test('the options are the ones the database accepts', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261227000000_member_details.sql', import.meta.url), 'utf8')
  const codes = pattern => pattern.exec(sql)[1].match(/'(\w+)'/g).map(code => code.slice(1, -1))
  assert.deepEqual(SOURCES.map(option => option.value), codes(/check \(source in \((.+?)\)\)/))
  assert.deepEqual(RELATIONS.map(option => option.value), codes(/check \(caparica_relation in \((.+?)\)\)/))
  assert.deepEqual(PURPOSES.map(option => option.value), codes(/check \(purposes <@ array\[(.+?)\]\)/))
})

test('Instagram links and names, and Portuguese or international phones, are normalised', () => {
  for (const value of ['@Ana.Silva', 'ana.silva', ' https://www.instagram.com/ana.silva/?hl=pt ', 'instagram.com/Ana.Silva']) {
    assert.equal(normalizeInstagram(value), 'ana.silva')
  }
  assert.equal(normalizePhone('912 345 678'), '+351912345678')
  assert.equal(normalizePhone('0034 612 345 678'), '+34612345678')
  assert.equal(normalizePhone(''), '')
})

test('required answers, and the text for Outro, must be filled in', () => {
  assert.deepEqual(Object.keys(detailsErrors(detailsForm(null))), ['source', 'relation', 'purposes'])
  assert.deepEqual(detailsErrors(valid()), {})
  assert.deepEqual(Object.keys(detailsErrors(valid({ source: 'other', purposes: ['other'], purposeOther: ' ' }))), ['sourceOther', 'purposeOther'])
  assert.deepEqual(Object.keys(detailsErrors(valid({ instagram: 'ana silva', phone: '12' }))), ['instagram', 'phone'])
})

test('Outro text is sent only while Outro is chosen; blanks become null', () => {
  const args = detailsArgs(valid({ sourceOther: 'left over', purposes: ['surf', 'other'], purposeOther: ' Fotografia ', notes: '  ' }))
  assert.equal(args.p_source_other, null)
  assert.equal(args.p_purpose_other, 'Fotografia')
  assert.equal(args.p_notes, null)
  assert.equal(args.p_phone, null)
})

test('a request waits for an answer newer than itself, and can be repeated after 24 hours', () => {
  const requested = '2026-12-27T10:00:00Z'
  assert.equal(awaitingAnswer(null), false)
  assert.equal(awaitingAnswer({ answers_updated_at: requested }), false)
  assert.equal(awaitingAnswer({ requested_at: requested }), true)
  assert.equal(awaitingAnswer({ requested_at: requested, answers_updated_at: '2026-12-26T10:00:00Z' }), true)
  assert.equal(awaitingAnswer({ requested_at: requested, answers_updated_at: '2026-12-27T10:00:01Z' }), false)
  assert.equal(canRequestInfo(null), true)
  assert.equal(canRequestInfo({ requested_at: requested }, Date.parse('2026-12-28T09:59:59Z')), false)
  assert.equal(canRequestInfo({ requested_at: requested }, Date.parse('2026-12-28T10:00:00Z')), true)
})

test('admins read answers as labels, without the empty ones', () => {
  assert.deepEqual(answerList({ requested_at: 'x' }), [])
  assert.deepEqual(answerList({ answered_at: 'x', source: 'other', source_other: 'Rádio', caparica_relation: 'not_yet', purposes: ['other', 'surf'], purpose_other: 'Fotografia', instagram: 'ana' }), [
    { label: 'Instagram', value: '@ana' },
    { label: 'Como conheceu a Huna', value: 'Outro: Rádio' },
    { label: 'Relação com a Caparica', value: 'Ainda não conheço' },
    { label: 'Para que quer ver as câmaras', value: 'Surf, Outro: Fotografia' }
  ])
})

function form ({ details = null, rpc } = {}) {
  const calls = []
  const emitted = []
  const options = loadComponent('src/components/MemberDetailsForm.vue', {
    ...access,
    ...memberDetails,
    authClient: () => ({ async rpc (name, args) { calls.push([name, args]); return rpc ? rpc() : { answered_at: 'now' } } })
  })
  const self = { details, $emit: (...args) => emitted.push(args) }
  Object.assign(self, options.data.call(self))
  for (const [name, fn] of Object.entries(options.methods)) self[name] = fn.bind(self)
  for (const [name, fn] of Object.entries(options.computed)) Object.defineProperty(self, name, { get: fn.bind(self) })
  return { self, calls, emitted }
}

test('the form starts with the saved answers', () => {
  const saved = { source: 'other', source_other: 'Rádio', caparica_relation: 'regular', purposes: ['surf'], instagram: 'ana', phone: '+351912345678' }
  const { self } = form({ details: saved })
  assert.equal(self.form.instagram, '@ana')
  assert.equal(self.form.sourceOther, 'Rádio')
  self.form.purposes.push('work')
  assert.deepEqual(saved.purposes, ['surf'], 'typing does not change the saved answers')
})

test('mistakes are shown only after trying to send, and nothing is sent', async () => {
  const { self, calls } = form()
  assert.deepEqual(plain(self.errors), {})
  await self.save()
  assert.equal(calls.length, 0)
  assert.ok(self.errors.source)
  assert.match(self.error, /Verifica as respostas/)
})

test('saving sends the answers and reports the saved row', async () => {
  const { self, calls, emitted } = form()
  Object.assign(self.form, { source: 'google', relation: 'regular', purposes: ['surf'] })
  await self.save()
  assert.equal(calls[0][0], 'save_member_details')
  assert.equal(calls[0][1].p_source, 'google')
  assert.deepEqual(plain(emitted), [['saved', { answered_at: 'now' }]])
  assert.equal(self.saving, false)
})

test('a failed save keeps the text; a decided request is checked again', async () => {
  const fail = message => () => { const error = new Error(message); error.code = message; throw error }
  const offline = form({ rpc: fail('network_error') })
  Object.assign(offline.self.form, valid({ notes: 'Olá' }))
  await offline.self.save()
  assert.match(offline.self.error, /Sem ligação/)
  assert.equal(offline.self.form.notes, 'Olá')
  assert.deepEqual(offline.emitted, [])

  const decided = form({ rpc: fail('not_pending') })
  Object.assign(decided.self.form, valid())
  await decided.self.save()
  assert.deepEqual(decided.emitted, [['not-pending']])
})
