import assert from 'node:assert/strict'
import test from 'node:test'
import * as access from '../src/utils/camera-access.mjs'
import { loadComponent } from './helpers/load-component.mjs'

function page ({ me, members = [], invitations = [], rpc } = {}) {
  const calls = []
  const client = {
    async select (table, query) { calls.push(['select', table, query]); return table === 'members' ? members : invitations },
    async rpc (name, args) { calls.push(['rpc', name, args]); return rpc ? rpc(name, args) : null }
  }
  const copied = []
  const options = loadComponent('src/pages/Members.vue', {
    ...access,
    authClient: () => client,
    copyText: async text => { copied.push(text) },
    window: { location: { origin: 'https://www.huna.pt' } }
  })
  const self = { account: { member: me, signOut () {} } }
  Object.assign(self, options.data.call(self))
  for (const [name, fn] of Object.entries(options.methods)) self[name] = fn.bind(self)
  for (const [name, fn] of Object.entries(options.computed)) Object.defineProperty(self, name, { get: fn.bind(self) })
  return { self, calls, copied }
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
  assert.equal(calls.length, 2)
  assert.doesNotMatch(calls[0][2], /invited_by=eq/)
  assert.equal(self.memberName(rita.invited_by), 'Bruno Costa')
  assert.equal(self.memberName(bruno.approved_by), 'Eu')
  assert.equal(self.invitedCount('b'), 1)
  assert.deepEqual(self.pendingMembers.map(member => member.id), ['d'])
  await self.approve(dora)
  assert.deepEqual(JSON.parse(JSON.stringify(calls[2])), ['rpc', 'approve_member', { p_member: 'd' }])
})

test('server refusals are shown, not swallowed', async () => {
  const { self } = page({ me: ana, rpc: () => { const error = new Error('already_member'); error.code = 'P0001'; throw error } })
  self.inviteEmail = 'ana@x.pt'
  await self.createInvitation()
  assert.match(self.inviteError, /já tem acesso/)
  assert.equal(self.inviting, false)
})
