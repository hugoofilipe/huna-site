import assert from 'node:assert/strict'
import test from 'node:test'
import * as access from '../src/utils/camera-access.mjs'
import * as memberDetails from '../src/utils/member-details.mjs'
import { loadComponent } from './helpers/load-component.mjs'

function page ({ me, members = [], invitations = [], details = [], rpc, invoke } = {}) {
  const calls = []
  const client = {
    async select (table, query) {
      calls.push(['select', table, query])
      if (table !== 'member_details') return table === 'members' ? members : invitations
      if (details instanceof Error) throw details
      const id = /member_id=eq\.(.+)$/.exec(query)
      return id ? details.filter(row => row.member_id === id[1]) : details
    },
    async invoke (name, body) { calls.push(['invoke', name, body]); return invoke ? invoke(name, body) : { sent: true } },
    async rpc (name, args) { calls.push(['rpc', name, args]); return rpc ? rpc(name, args) : null }
  }
  const copied = []
  const options = loadComponent('src/pages/Members.vue', {
    ...access,
    ...memberDetails,
    authClient: () => client,
    copyText: async text => { copied.push(text) },
    window: { location: { origin: 'https://www.huna.pt' } }
  })
  const self = { account: { member: me, signOut () {} } }
  Object.assign(self, options.data.call(self))
  for (const [name, fn] of Object.entries(options.methods)) self[name] = fn.bind(self)
  for (const [name, fn] of Object.entries(options.computed)) Object.defineProperty(self, name, { get: fn.bind(self) })
  return { self, calls, copied, options }
}

const ana = { id: 'a', first_name: 'Ana', last_name: 'Silva', email: 'ana@x.pt', status: 'active', is_admin: false }
const hugo = { id: 'h', first_name: 'Hugo', last_name: 'Filipe', email: 'h@x.pt', status: 'active', is_admin: true }

test('members only load their own invitations, never the member list', async () => {
  const { self, calls } = page({ me: ana })
  await self.load()
  assert.equal(calls.length, 1)
  assert.match(calls[0][2], /&invited_by=eq\.a$/)
  assert.doesNotMatch(calls[0][2], /token/)
})

test('creating an invitation shows a link for that email only', async () => {
  const { self, calls, copied } = page({ me: ana, rpc: () => ({ email: 'rui@x.pt', token: 'tok123' }) })
  self.inviteEmail = ' Rui@X.pt '
  await self.createInvitation()
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), ['rpc', 'create_member_invitation', { p_email: 'rui@x.pt' }])
  assert.equal(self.createdLink, 'https://www.huna.pt/caparica?convite=tok123')
  assert.equal(self.createdEmail, 'rui@x.pt')
  assert.equal(self.inviteEmail, '')
  await self.copyLink()
  assert.deepEqual(copied, ['https://www.huna.pt/caparica?convite=tok123'])
  assert.equal(self.copied, true)
})

test('admins see who invited and who approved each member, and pending requests', async () => {
  const bruno = { id: 'b', first_name: 'Bruno', last_name: 'Costa', email: 'b@x.pt', status: 'active', invited_by: 'h', approved_by: 'h' }
  const rita = { id: 'r', first_name: 'Rita', last_name: 'Lopes', email: 'r@x.pt', status: 'active', invited_by: 'b', approved_by: 'b' }
  const dora = { id: 'd', first_name: 'Dora', last_name: 'Dias', email: 'd@x.pt', status: 'pending', invited_by: null, approved_by: null }
  const { self, calls } = page({ me: hugo, members: [hugo, bruno, rita, dora] })
  await self.load()
  assert.deepEqual(calls.map(call => call[1]), ['member_invitations', 'members', 'member_details'])
  assert.doesNotMatch(calls[0][2], /invited_by=eq/)
  assert.equal(self.memberName(rita.invited_by), 'Bruno Costa')
  assert.equal(self.memberName(bruno.approved_by), 'Eu')
  assert.equal(self.invitedCount('b'), 1)
  assert.deepEqual(self.pendingMembers.map(member => member.id), ['d'])
  await self.approve(dora)
  assert.deepEqual(JSON.parse(JSON.stringify(calls[3])), ['rpc', 'approve_member', { p_member: 'd' }])
})

test('server refusals are shown, not swallowed', async () => {
  const { self } = page({ me: ana, rpc: () => { const error = new Error('already_member'); error.code = 'P0001'; throw error } })
  self.inviteEmail = 'ana@x.pt'
  await self.createInvitation()
  assert.match(self.inviteError, /já tem acesso/)
  assert.equal(self.inviting, false)
})

const dora = { id: 'd', first_name: 'Dora', last_name: 'Dias', email: 'd@x.pt', status: 'pending' }
const dorasAnswers = { member_id: 'd', requested_at: '2026-12-01T10:00:00Z', answered_at: '2026-12-02T10:00:00Z', answers_updated_at: '2026-12-02T10:00:00Z', source: 'google', caparica_relation: 'regular', purposes: ['surf'] }
const names = calls => calls.map(call => call[1])

test('admins see when details were asked for and answered', async () => {
  const { self } = page({ me: hugo, members: [hugo, dora], details: [dorasAnswers] })
  await self.load()
  assert.equal(self.answered(dora), true)
  assert.equal(self.answered(hugo), false)
  assert.match(self.infoStatus(dora), /^Informações pedidas em 0?1\/12\/2026 · Respondeu em 0?2\/12\/2026$/)
  assert.equal(self.infoStatus(hugo), '')
  assert.equal(self.canRequestInfo(dora), true)
})

test('asking for details calls the email function and reloads', async () => {
  const { self, calls } = page({ me: hugo, members: [hugo, dora] })
  await self.requestInfo(dora)
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), ['invoke', 'request-member-info', { member: 'd' }])
  assert.ok(names(calls).includes('member_details'))
  assert.equal(self.busyId, null)
  assert.equal(self.askingId, null)
})

test('a failed email is explained next to the person', async () => {
  const { self } = page({ me: hugo, invoke: () => { const error = new Error('send_failed'); error.code = 'send_failed'; throw error } })
  await self.requestInfo(dora)
  assert.match(self.infoError, /Não foi possível enviar o email/)
  assert.equal(self.infoErrorId, 'd')
  assert.equal(self.busyId, null)
})

test('the members page still works when the answers cannot be loaded', async () => {
  const { self } = page({ me: hugo, members: [hugo, dora], details: new Error('boom') })
  await self.load()
  assert.equal(self.loadError, '')
  assert.equal(self.members.length, 2)
  assert.match(self.detailsError, /Ocorreu um erro/)
})

test('refusing takes one click without answers, and asks first when there are some', async () => {
  const without = page({ me: hugo, members: [hugo, dora] })
  await without.self.refuse(dora)
  assert.ok(names(without.calls).includes('revoke_member'))
  assert.equal(without.self.refusalOpen, false)

  // The answers arrived after the page was loaded.
  const details = []
  const late = page({ me: hugo, members: [hugo, dora], details })
  await late.self.load()
  details.push(dorasAnswers)
  await late.self.refuse(dora)
  assert.ok(!names(late.calls).includes('revoke_member'))
  assert.equal(late.self.refusalOpen, true)
  assert.match(late.self.refusalWarning, /serão apagadas/)
  assert.equal(late.self.answered(dora), true, 'the admin can now read them')

  const unknown = page({ me: hugo, members: [hugo, dora], details: new Error('boom') })
  await unknown.self.refuse(dora)
  assert.ok(!names(unknown.calls).includes('revoke_member'))
  assert.equal(unknown.self.refusalOpen, true)
})

const settle = () => new Promise(resolve => setImmediate(resolve))
const report = (name, args) => name === 'member_activity_summary'
  ? [{ member_id: 'a', page_views: 3, last_visit: '2026-12-20T12:00:00Z' }]
  : { sections: [], hours: [], days: [] }

test('only admins ask for usage reports', async () => {
  const member = page({ me: ana })
  member.options.created.call(member.self)
  await settle()
  assert.ok(!member.calls.some(call => call[0] === 'rpc'))

  const admin = page({ me: hugo, members: [hugo, ana], rpc: report })
  admin.options.created.call(admin.self)
  await settle()
  assert.deepEqual(admin.calls.filter(call => call[0] === 'rpc').map(call => call[1]), ['member_activity_summary', 'member_stats'])
  assert.equal(admin.self.pageViews('a'), 3)
  assert.match(admin.self.lastVisit('a'), /^20\/12\/2026$/)
  assert.equal(admin.self.pageViews('h'), 0)
  assert.equal(admin.self.lastVisit('h'), '—')
})

test('a failed report is not shown as zero and leaves member management alone', async () => {
  const { self, options } = page({ me: hugo, members: [hugo, ana], rpc: () => { throw new Error('boom') } })
  assert.equal(self.pageViews('a'), '…')
  options.created.call(self)
  await settle()
  assert.equal(self.pageViews('a'), 'n/d')
  assert.equal(self.lastVisit('a'), 'n/d')
  assert.ok(self.activityError)
  assert.ok(self.statsError)
  assert.equal(self.stats, null)
  assert.equal(self.loadError, '')
  assert.equal(self.members.length, 2)
})

test('the reports sit behind the admin check in the template', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../src/pages/Members.vue', import.meta.url), 'utf8')
  assert.match(source, /<section v-if="isAdmin" class="members-card">\s*<h2>Estatísticas/)
  assert.match(source, /<section v-if="isAdmin" class="members-card">\s*<h2>Membros<\/h2>[\s\S]*Última visita/)
})

test('the stats name sections and format time', () => {
  const stats = loadComponent('src/components/MemberStats.vue', { WEATHER_SECTION: ':weather' })
  assert.equal(stats.methods.sectionName({ key: ':weather', title: null }), 'Previsão meteorológica')
  assert.equal(stats.methods.sectionName({ key: 'cds', title: 'CDS' }), 'CDS')
  assert.equal(stats.methods.sectionName({ key: 'gone', title: null }), 'gone')
  assert.deepEqual([12000, 723000, 3900000].map(ms => stats.methods.duration(ms)), ['12 s', '12 min 3 s', '1 h 5 min'])
  assert.equal(stats.methods.dayLabel('2026-12-01'), '01/12/2026')
  assert.equal(stats.computed.busiestHour.call({ stats: { hours: [] } }), 1)
})
