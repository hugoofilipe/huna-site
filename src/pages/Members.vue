<template>
  <q-page class="members-page">
    <div class="members-inner">
      <div class="row items-center q-mb-md">
        <q-btn flat no-caps icon="arrow_back" label="Voltar às câmaras" to="/caparica" />
        <q-space />
        <q-btn flat no-caps icon="logout" label="Sair" @click="account.signOut()" />
      </div>

      <h1>{{ isAdmin ? 'Membros e convites' : 'Convidar amigos' }}</h1>
      <p v-if="loadError" role="alert" class="members-error">
        {{ loadError }}
        <q-btn flat no-caps label="Tentar novamente" @click="load" />
      </p>

      <section class="members-card">
        <h2>Novo convite</h2>
        <p class="members-muted">
          O convite só funciona para o email indicado, pode ser usado uma vez e expira em 14 dias.
          Quem o aceitar fica com acesso de imediato. Partilha o link tu mesmo.
        </p>
        <form class="row q-col-gutter-sm items-start" @submit.prevent="createInvitation">
          <div class="col-12 col-sm">
            <q-input v-model="inviteEmail" outlined dense type="email" label="Email da pessoa" :disable="inviting" />
          </div>
          <div class="col-12 col-sm-auto">
            <q-btn type="submit" unelevated no-caps class="members-primary" label="Criar convite" :loading="inviting" :disable="!inviteEmailValid" />
          </div>
        </form>
        <p v-if="inviteError" role="alert" class="members-error q-mt-sm">{{ inviteError }}</p>
        <div v-if="createdLink" class="members-link q-mt-md">
          <p>Convite para <strong>{{ createdEmail }}</strong>:</p>
          <q-input :value="createdLink" outlined dense readonly />
          <q-btn unelevated no-caps class="members-primary q-mt-sm" icon="content_copy" :label="copied ? 'Copiado' : 'Copiar link'" @click="copyLink" />
        </div>
      </section>

      <section v-if="isAdmin" class="members-card">
        <h2>Pedidos pendentes</h2>
        <p v-if="detailsError" role="alert" class="members-error">Não foi possível carregar as respostas. {{ detailsError }}</p>
        <p v-if="!pendingMembers.length" class="members-muted">Não há pedidos à espera.</p>
        <div v-for="member in pendingMembers" :key="member.id" class="members-pending">
          <div class="members-pending-person">
            <strong>{{ fullName(member) }}</strong>
            <div class="members-muted">{{ member.email }} · pediu em {{ formatDate(member.created_at) }}</div>
            <div v-if="infoStatus(member)" class="members-muted">{{ infoStatus(member) }}</div>
            <member-answers v-if="answered(member)" :details="detailsById[member.id]" />
          </div>
          <div>
            <q-btn unelevated no-caps class="members-primary" label="Aprovar" :disable="busyId === member.id" @click="approve(member)" />
            <q-btn
              flat
              no-caps
              label="Pedir informações"
              :loading="askingId === member.id"
              :disable="busyId === member.id || !canRequestInfo(member)"
              @click="requestInfo(member)"
            />
            <q-btn flat no-caps label="Recusar" :disable="busyId === member.id" @click="refuse(member)" />
          </div>
          <p v-if="infoError && infoErrorId === member.id" role="alert" class="members-error members-pending-error">{{ infoError }}</p>
        </div>
      </section>

      <section class="members-card">
        <h2>{{ isAdmin ? 'Todos os convites' : 'Os meus convites' }}</h2>
        <p v-if="!invitations.length" class="members-muted">Ainda não há convites.</p>
        <div v-else class="members-table">
          <q-markup-table flat dense>
            <thead>
              <tr>
                <th class="text-left">Email</th>
                <th v-if="isAdmin" class="text-left">Convidado por</th>
                <th class="text-left">Criado</th>
                <th class="text-left">Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="invitation in invitations" :key="invitation.id">
                <td>{{ invitation.email }}</td>
                <td v-if="isAdmin">{{ memberName(invitation.invited_by) }}</td>
                <td>{{ formatDate(invitation.created_at) }}</td>
                <td>{{ invitationLabel(invitation) }}</td>
                <td class="text-right">
                  <q-btn
                    v-if="invitationState(invitation) === 'open'"
                    flat
                    dense
                    no-caps
                    label="Cancelar"
                    :disable="busyId === invitation.id"
                    @click="cancelInvitation(invitation)"
                  />
                </td>
              </tr>
            </tbody>
          </q-markup-table>
        </div>
      </section>

      <section v-if="isAdmin" class="members-card">
        <h2>Membros</h2>
        <p v-if="activityError" role="alert" class="members-error">
          Não foi possível carregar as visitas. {{ activityError }}
          <q-btn flat no-caps label="Tentar novamente" @click="loadActivity" />
        </p>
        <p v-else class="members-muted">Visitas à página das câmaras nos últimos 12 meses.</p>
        <div class="members-table">
          <q-markup-table flat dense>
            <thead>
              <tr>
                <th class="text-left">Nome</th>
                <th class="text-left">Email</th>
                <th class="text-left">Estado</th>
                <th class="text-left">Convidado por</th>
                <th class="text-left">Aprovado por</th>
                <th class="text-right">Convidou</th>
                <th class="text-left">Desde</th>
                <th class="text-right">Visitas</th>
                <th class="text-left">Última visita</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="member in members" :key="member.id">
                <td>
                  {{ fullName(member) }}<span v-if="member.is_admin" class="members-muted"> · admin</span>
                  <details v-if="answered(member)">
                    <summary class="members-muted">Respostas</summary>
                    <member-answers :details="detailsById[member.id]" />
                  </details>
                </td>
                <td>{{ member.email }}</td>
                <td>{{ statusLabel(member.status) }}</td>
                <td>{{ member.invited_by ? memberName(member.invited_by) : 'Pedido direto' }}</td>
                <td>{{ member.approved_by ? memberName(member.approved_by) : '—' }}</td>
                <td class="text-right">{{ invitedCount(member.id) }}</td>
                <td>{{ formatDate(member.created_at) }}</td>
                <td class="text-right">{{ pageViews(member.id) }}</td>
                <td>{{ lastVisit(member.id) }}</td>
                <td class="text-right">
                  <template v-if="member.id !== me.id">
                    <q-btn v-if="member.status === 'active'" flat dense no-caps label="Remover acesso" :disable="busyId === member.id" @click="revoke(member)" />
                    <q-btn v-else-if="member.status === 'revoked'" flat dense no-caps label="Repor acesso" :disable="busyId === member.id" @click="approve(member)" />
                  </template>
                </td>
              </tr>
            </tbody>
          </q-markup-table>
        </div>
      </section>

      <section v-if="isAdmin" class="members-card">
        <h2>Estatísticas (últimos 30 dias)</h2>
        <p v-if="statsError" role="alert" class="members-error">
          Não foi possível carregar as estatísticas. {{ statsError }}
          <q-btn flat no-caps label="Tentar novamente" @click="loadStats" />
        </p>
        <member-stats v-else-if="stats" :stats="stats" />
        <p v-else role="status" class="members-muted">A carregar…</p>
      </section>
    </div>

    <q-dialog v-model="refusalOpen">
      <q-card>
        <q-card-section v-if="refusing">
          Recusar o pedido de {{ fullName(refusing) }}? {{ refusalWarning }}
        </q-card-section>
        <q-card-actions align="right">
          <q-btn v-close-popup flat no-caps label="Cancelar" />
          <q-btn v-close-popup flat no-caps class="members-error" label="Recusar" @click="revoke(refusing)" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script>
import { authClient } from 'src/utils/auth-client.mjs'
import { errorMessage, invitationLink, invitationState, isValidEmail, normalizeEmail } from 'src/utils/camera-access.mjs'
import { copyText } from 'src/utils/clipboard.mjs'
import { canRequestInfo, hasAnswers } from 'src/utils/member-details.mjs'
import MemberAnswers from 'src/components/MemberAnswers.vue'
import MemberStats from 'src/components/MemberStats.vue'

const INVITATION_COLUMNS = 'id,email,invited_by,created_at,expires_at,accepted_by,accepted_at,revoked_at'
const STATUS_LABELS = { active: 'Ativo', pending: 'Pendente', revoked: 'Sem acesso' }
const INVITATION_LABELS = { open: 'Por aceitar', accepted: 'Aceite', cancelled: 'Cancelado', expired: 'Expirado' }

export default {
  name: 'Members',
  components: { MemberAnswers, MemberStats },
  inject: ['account'],
  data () {
    return {
      members: [],
      details: [],
      detailsError: '',
      // Usage reports; null until loaded, so that a failure never reads as zero.
      activity: null,
      activityError: '',
      stats: null,
      statsError: '',
      invitations: [],
      loadError: '',
      inviteEmail: '',
      inviteError: '',
      inviting: false,
      createdLink: '',
      createdEmail: '',
      copied: false,
      busyId: null,
      askingId: null,
      infoError: '',
      infoErrorId: null,
      refusing: null,
      refusalOpen: false,
      refusalWarning: ''
    }
  },
  computed: {
    me () {
      return this.account.member || {}
    },
    isAdmin () {
      return !!this.me.is_admin
    },
    inviteEmailValid () {
      return isValidEmail(this.inviteEmail)
    },
    pendingMembers () {
      return this.members.filter(member => member.status === 'pending')
    },
    membersById () {
      const map = {}
      for (const member of this.members) map[member.id] = member
      return map
    },
    activityById () {
      const map = {}
      for (const row of this.activity || []) map[row.member_id] = row
      return map
    },
    detailsById () {
      const map = {}
      for (const details of this.details) map[details.member_id] = details
      return map
    }
  },
  created () {
    this.load()
    // Apart from load(): the reports must never hold up managing members.
    if (this.isAdmin) {
      this.loadActivity()
      this.loadStats()
    }
  },
  methods: {
    async load () {
      this.loadError = ''
      const client = authClient()
      try {
        const filter = this.isAdmin ? '' : '&invited_by=eq.' + encodeURIComponent(this.me.id)
        const [invitations, members, details] = await Promise.all([
          client.select('member_invitations', 'select=' + INVITATION_COLUMNS + '&order=created_at.desc' + filter),
          this.isAdmin ? client.select('members', 'select=*&order=created_at.desc') : Promise.resolve([]),
          // Without the answers the rest of the page still works.
          this.isAdmin ? client.select('member_details', 'select=*').catch(error => ({ error })) : Promise.resolve([])
        ])
        this.invitations = invitations || []
        this.members = members || []
        this.detailsError = details && details.error ? errorMessage(details.error) : ''
        if (!this.detailsError) this.details = details || []
      } catch (error) {
        this.loadError = errorMessage(error)
      }
    },

    async loadActivity () {
      this.activityError = ''
      try {
        this.activity = await authClient().rpc('member_activity_summary') || []
      } catch (error) {
        this.activity = null
        this.activityError = errorMessage(error)
      }
    },

    async loadStats () {
      this.statsError = ''
      this.stats = null
      try {
        this.stats = await authClient().rpc('member_stats')
      } catch (error) {
        this.statsError = errorMessage(error)
      }
    },

    pageViews (id) {
      if (!this.activity) return this.activityError ? 'n/d' : '…'
      const row = this.activityById[id]
      return row ? row.page_views : 0
    },

    lastVisit (id) {
      if (!this.activity) return this.activityError ? 'n/d' : '…'
      const row = this.activityById[id]
      return row ? this.formatDate(row.last_visit) : '—'
    },

    async createInvitation () {
      if (!this.inviteEmailValid) return
      this.inviting = true
      this.inviteError = ''
      this.copied = false
      try {
        const result = await authClient().rpc('create_member_invitation', { p_email: normalizeEmail(this.inviteEmail) })
        this.createdEmail = result.email
        this.createdLink = invitationLink(window.location.origin, result.token)
        this.inviteEmail = ''
        await this.load()
      } catch (error) {
        this.inviteError = errorMessage(error)
      } finally {
        this.inviting = false
      }
    },

    async copyLink () {
      try {
        await copyText(this.createdLink)
        this.copied = true
      } catch (error) {
        this.inviteError = 'Não foi possível copiar. Seleciona o link e copia-o manualmente.'
      }
    },

    async runAction (id, name, args) {
      this.busyId = id
      this.loadError = ''
      try {
        await authClient().rpc(name, args)
        await this.load()
      } catch (error) {
        this.loadError = errorMessage(error)
      } finally {
        this.busyId = null
      }
    },

    approve (member) {
      return this.runAction(member.id, 'approve_member', { p_member: member.id })
    },

    revoke (member) {
      return this.runAction(member.id, 'revoke_member', { p_member: member.id })
    },

    async requestInfo (member) {
      this.busyId = this.askingId = member.id
      this.infoError = ''
      try {
        await authClient().invoke('request-member-info', { member: member.id })
        await this.load()
      } catch (error) {
        this.infoError = errorMessage(error)
        this.infoErrorId = member.id
      } finally {
        this.busyId = this.askingId = null
      }
    },

    // Refusing deletes the answers, so look for new ones first: they may have
    // arrived after this page was loaded.
    async refuse (member) {
      this.busyId = member.id
      let warning = ''
      try {
        const rows = await authClient().select('member_details', 'select=*&member_id=eq.' + encodeURIComponent(member.id))
        const details = rows && rows[0]
        this.details = this.details.filter(item => item.member_id !== member.id).concat(details || [])
        if (hasAnswers(details)) warning = 'As respostas serão apagadas.'
      } catch (error) {
        warning = 'Não foi possível verificar se há respostas. Se houver, serão apagadas.'
      } finally {
        this.busyId = null
      }
      if (!warning) return this.revoke(member)
      this.refusalWarning = warning
      this.refusing = member
      this.refusalOpen = true
    },

    answered (member) {
      return hasAnswers(this.detailsById[member.id])
    },

    canRequestInfo (member) {
      return canRequestInfo(this.detailsById[member.id])
    },

    infoStatus (member) {
      const details = this.detailsById[member.id] || {}
      return [
        details.requested_at && 'Informações pedidas em ' + this.formatDate(details.requested_at),
        details.answers_updated_at && 'Respondeu em ' + this.formatDate(details.answers_updated_at)
      ].filter(Boolean).join(' · ')
    },

    cancelInvitation (invitation) {
      return this.runAction(invitation.id, 'revoke_member_invitation', { p_invitation: invitation.id })
    },

    invitationState (invitation) {
      return invitationState(invitation)
    },

    invitationLabel (invitation) {
      const state = invitationState(invitation)
      const label = INVITATION_LABELS[state]
      if (state === 'accepted' && this.isAdmin && invitation.accepted_by) return label + ' por ' + this.memberName(invitation.accepted_by)
      return label
    },

    statusLabel (status) {
      return STATUS_LABELS[status] || status
    },

    fullName (member) {
      return member.first_name + ' ' + member.last_name
    },

    memberName (id) {
      if (id === this.me.id) return 'Eu'
      const member = this.membersById[id]
      return member ? this.fullName(member) : '—'
    },

    invitedCount (id) {
      return this.members.filter(member => member.invited_by === id).length
    },

    formatDate (value) {
      return value ? new Date(value).toLocaleDateString('pt-PT') : ''
    }
  }
}
</script>

<style lang="sass">
.members-page
  background: #f4f4f4
  color: #1d1d1d
  padding: 24px 16px 48px
  font-family: "Poppins", sans-serif
  h1
    font-size: 1.8rem
    line-height: 2.2rem
    font-weight: 600
    margin: 0 0 16px
  h2
    font-size: 1.2rem
    line-height: 1.6rem
    font-weight: 600
    margin: 0 0 8px
  input
    font-size: 16px

.members-inner
  max-width: 960px
  margin: 0 auto

.members-card
  background: white
  border-radius: 16px
  padding: 20px
  margin-bottom: 16px

.members-muted
  color: #666666

.members-error
  color: #b00020

.members-primary
  background: #00704A
  color: white

.members-pending
  display: flex
  flex-wrap: wrap
  gap: 8px
  justify-content: space-between
  align-items: center
  padding: 8px 0
  border-top: 1px solid #eeeeee

.members-pending-person
  flex: 1 1 320px
  min-width: 0
  overflow-wrap: anywhere

.members-pending-error
  flex-basis: 100%
  margin: 0

.members-table
  overflow-x: auto
  summary
    // The global reset hides the arrow.
    display: list-item
    cursor: pointer
  .member-answers
    min-width: 280px
</style>
