<template>
  <div v-if="state === 'active'" class="access-gate-content">
    <slot />
  </div>
  <div v-else class="access-gate">
    <div class="access-card">
      <img class="access-logo" src="icons/android-chrome-192x192.png" alt="Huna" />

      <div v-if="state === 'loading'" role="status" class="q-py-lg">
        <q-spinner size="32px" color="primary" />
        <p class="q-mt-md">A verificar o acesso…</p>
      </div>

      <template v-else-if="state === 'unconfigured' || state === 'error'">
        <h1>Câmaras da Caparica</h1>
        <p role="alert">{{ error || 'O acesso às câmaras ainda não está configurado.' }}</p>
        <q-btn v-if="state === 'error'" no-caps unelevated class="access-primary" label="Tentar novamente" @click="load" />
      </template>

      <template v-else-if="state === 'signed-out'">
        <h1>Câmaras da Caparica</h1>
        <p v-if="hasInvitation" class="access-note">Recebeste um convite. Entra com o email para onde foi enviado.</p>
        <p v-else class="access-lead">Entra ou cria a tua conta para ver as câmaras.</p>
        <p v-if="error" role="alert" class="access-error">{{ error }}</p>

        <template v-if="!codeSent">
          <q-btn
            no-caps
            unelevated
            class="access-google full-width"
            icon="fab fa-google"
            label="Continuar com Google"
            :disable="busy"
            @click="signInWithGoogle"
          />
          <div class="access-divider"><span>ou</span></div>
          <form @submit.prevent="sendCode">
            <q-input
              v-model="email"
              outlined
              type="email"
              label="Email"
              autocomplete="email"
              :disable="busy"
            />
            <q-btn
              type="submit"
              no-caps
              unelevated
              class="access-primary full-width q-mt-md"
              label="Continuar com email"
              :loading="busy"
              :disable="!emailValid"
            />
          </form>
        </template>

        <form v-else @submit.prevent="verifyCode">
          <p>Enviámos um código para <strong>{{ email }}</strong>. Escreve-o aqui.</p>
          <p class="access-small">O código é válido durante 1 hora. Se não o encontrares, vê também a pasta de spam.</p>
          <q-input
            v-model="code"
            outlined
            label="Código"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="10"
            :disable="busy"
            autofocus
          />
          <q-btn
            type="submit"
            no-caps
            unelevated
            class="access-primary full-width q-mt-md"
            label="Entrar"
            :loading="busy"
            :disable="!codeValid"
          />
          <div class="row justify-between q-mt-sm">
            <q-btn flat no-caps dense label="Usar outro email" :disable="busy" @click="changeEmail" />
            <q-btn
              flat
              no-caps
              dense
              :label="resendIn > 0 ? 'Pedir novo código (' + resendIn + ' s)' : 'Pedir novo código'"
              :disable="busy || resendIn > 0"
              @click="sendCode"
            />
          </div>
        </form>
      </template>

      <form v-else-if="state === 'profile'" @submit.prevent="saveProfile">
        <h1>Só falta o teu nome</h1>
        <p class="access-lead">Usamos estes dados para saberes quem tem acesso às câmaras.</p>
        <p v-if="error" role="alert" class="access-error">{{ error }}</p>
        <q-input v-model="firstName" outlined label="Primeiro nome" autocomplete="given-name" maxlength="80" :disable="busy" />
        <q-input v-model="lastName" outlined label="Último nome" autocomplete="family-name" maxlength="80" class="q-mt-sm" :disable="busy" />
        <q-input :value="account.email" outlined readonly label="Email" class="q-mt-sm" />
        <q-btn
          type="submit"
          no-caps
          unelevated
          class="access-primary full-width q-mt-md"
          label="Continuar"
          :loading="busy"
          :disable="!profileValid"
        />
        <q-btn flat no-caps dense class="q-mt-sm" label="Sair" :disable="busy" @click="signOut" />
      </form>

      <template v-else-if="state === 'pending'">
        <h1>Pedido enviado</h1>
        <p v-if="notice" role="alert" class="access-note">{{ notice }}</p>
        <p>O teu pedido de acesso aguarda aprovação. Se um membro te convidar, abre o link do convite e o acesso fica ativo de imediato.</p>

        <p v-if="detailsFailed" role="alert" class="access-small">Não foi possível carregar as perguntas sobre o teu pedido. Verifica novamente daqui a pouco.</p>
        <div v-else class="access-details">
          <p v-if="detailsRequested" class="access-note">Precisamos de mais alguma informação para decidir o teu pedido. Responde às perguntas abaixo.</p>
          <member-details-form
            v-if="detailsOpen"
            :details="details"
            @saved="detailsSaved"
            @cancel="detailsOpen = false"
            @not-pending="load"
          />
          <template v-else-if="detailsAnswered && !detailsRequested">
            <p role="status" class="access-note">Obrigado! Recebemos as tuas respostas.</p>
            <q-btn flat no-caps label="Editar respostas" @click="detailsOpen = true" />
          </template>
          <template v-else>
            <p v-if="!detailsRequested" class="access-small">Se quiseres, conta-nos um pouco sobre ti. Ajuda-nos a decidir o teu pedido.</p>
            <q-btn no-caps unelevated class="access-primary" :label="detailsRequested ? 'Responder às perguntas' : 'Responder a algumas perguntas (opcional)'" @click="detailsOpen = true" />
          </template>
        </div>

        <p class="access-small">Entraste como {{ account.email }}.</p>
        <p v-if="error" role="alert" class="access-error">{{ error }}</p>
        <q-btn flat no-caps label="Verificar novamente" :loading="checking" @click="checkAgain" />
        <q-btn flat no-caps label="Sair" @click="signOut" />
      </template>

      <template v-else-if="state === 'revoked'">
        <h1>Sem acesso</h1>
        <p>O teu acesso às câmaras foi removido.</p>
        <p class="access-small">Entraste como {{ account.email }}.</p>
        <q-btn flat no-caps label="Sair" @click="signOut" />
      </template>
    </div>
  </div>
</template>

<script>
import { authClient } from 'src/utils/auth-client.mjs'
import {
  INVITATION_KEY, RETURN_HASH_KEY, INVITATION_PARAM, errorMessage, isValidEmail, normalizeEmail,
  namesFromUser, register, resolveAccess
} from 'src/utils/camera-access.mjs'
import { awaitingAnswer, hasAnswers } from 'src/utils/member-details.mjs'
import MemberDetailsForm from './MemberDetailsForm.vue'

const RESEND_SECONDS = 60
const INVALID_INVITATION = 'O convite não é válido para este email: pode ter expirado, já ter sido usado ou ser para outro endereço. O teu pedido ficou a aguardar aprovação.'

function storageGet (storage, key) {
  try { return storage.getItem(key) } catch (error) { return null }
}

function storageSet (storage, key, value) {
  try {
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, value)
  } catch (error) {
    // Private browsing can refuse storage; sign-in still works without it.
  }
}

export default {
  name: 'AccessGate',
  components: { MemberDetailsForm },
  provide () {
    return { account: this.account }
  },
  data () {
    return {
      state: 'loading',
      error: '',
      notice: '',
      busy: false,
      email: '',
      code: '',
      codeSent: false,
      resendIn: 0,
      hasInvitation: false,
      firstName: '',
      lastName: '',
      checking: false,
      details: null,
      detailsFailed: false,
      detailsOpen: false,
      account: {
        member: null,
        email: '',
        signOut: () => this.signOut()
      }
    }
  },
  computed: {
    emailValid () {
      return isValidEmail(this.email)
    },
    codeValid () {
      return /^\d{6,10}$/.test(this.code.trim())
    },
    profileValid () {
      return !!this.firstName.trim() && !!this.lastName.trim()
    },
    detailsRequested () {
      return awaitingAnswer(this.details)
    },
    detailsAnswered () {
      return hasAnswers(this.details)
    }
  },
  created () {
    this.start()
  },
  beforeDestroy () {
    this.disposed = true
    clearInterval(this.resendTimer)
  },
  methods: {
    async start () {
      const client = authClient()
      if (!client.configured) {
        this.state = 'unconfigured'
        return
      }
      const route = this.$route
      const query = { ...route.query }
      const invitation = query[INVITATION_PARAM]
      const code = query.code
      const oauthError = query.error_code || query.error
      let hash = route.hash
      if (invitation) storageSet(window.localStorage, INVITATION_KEY, String(invitation))
      if (code || oauthError) {
        const saved = storageGet(window.sessionStorage, RETURN_HASH_KEY)
        storageSet(window.sessionStorage, RETURN_HASH_KEY, null)
        if (saved && !hash) hash = saved
      }
      for (const key of [INVITATION_PARAM, 'code', 'error', 'error_code', 'error_description']) delete query[key]
      this.hasInvitation = !!storageGet(window.localStorage, INVITATION_KEY)
      if (invitation || code || oauthError) {
        await this.$router.replace({ path: route.path, query, hash }).catch(() => {})
      }
      if (oauthError) this.error = errorMessage({ code: oauthError })
      if (code) {
        try {
          await client.exchangeCode(String(code))
        } catch (error) {
          this.error = errorMessage(error)
        }
      }
      await this.load()
    },

    async load () {
      this.state = 'loading'
      try {
        const result = await resolveAccess(authClient(), storageGet(window.localStorage, INVITATION_KEY))
        if (!this.disposed) this.apply(result)
      } catch (error) {
        if (this.disposed) return
        this.error = errorMessage(error)
        this.state = error.code === 'not_signed_in' ? 'signed-out' : 'error'
      }
    },

    // Unlike load(), keeps the pending screen up, with anything being typed.
    async checkAgain () {
      this.checking = true
      this.error = ''
      try {
        const result = await resolveAccess(authClient(), storageGet(window.localStorage, INVITATION_KEY))
        if (!this.disposed) this.apply(result)
      } catch (error) {
        if (!this.disposed) this.error = errorMessage(error)
      } finally {
        this.checking = false
      }
    },

    detailsSaved (details) {
      this.details = details
      this.detailsOpen = false
    },

    apply (result) {
      this.account.member = result.member || null
      this.account.email = (result.user && result.user.email) || (result.member && result.member.email) || ''
      if (result.invitationResult === 'invalid') this.notice = INVALID_INVITATION
      if (result.invitationResult === 'accepted' || result.invitationResult === 'invalid' || result.state === 'active' || result.state === 'revoked') {
        storageSet(window.localStorage, INVITATION_KEY, null)
        this.hasInvitation = false
      }
      if (result.state === 'profile') {
        const names = namesFromUser(result.user)
        if (!this.firstName) this.firstName = names.firstName
        if (!this.lastName) this.lastName = names.lastName
      }
      if (result.state === 'pending') {
        // A failed reload keeps an open form; it already has its answers.
        this.detailsFailed = !!result.detailsFailed && !this.detailsOpen
        if (!result.detailsFailed) this.details = result.details || null
        if (awaitingAnswer(this.details)) this.detailsOpen = true
      } else {
        this.clearDetails()
      }
      if (result.state !== 'signed-out') this.error = ''
      this.state = result.state
    },

    clearDetails () {
      this.details = null
      this.detailsFailed = false
      this.detailsOpen = false
    },

    async signInWithGoogle () {
      this.busy = true
      this.error = ''
      try {
        storageSet(window.sessionStorage, RETURN_HASH_KEY, this.$route.hash || null)
        const url = await authClient().googleSignInUrl(window.location.origin + this.$route.path)
        window.location.assign(url)
      } catch (error) {
        this.error = errorMessage(error)
        this.busy = false
      }
    },

    async sendCode () {
      if (!this.emailValid || this.resendIn > 0) return
      this.busy = true
      this.error = ''
      this.email = normalizeEmail(this.email)
      try {
        await authClient().sendEmailCode(this.email)
        this.codeSent = true
        this.code = ''
        this.startResendTimer()
      } catch (error) {
        this.error = errorMessage(error)
      } finally {
        this.busy = false
      }
    },

    startResendTimer () {
      clearInterval(this.resendTimer)
      this.resendIn = RESEND_SECONDS
      this.resendTimer = setInterval(() => {
        this.resendIn -= 1
        if (this.resendIn <= 0) clearInterval(this.resendTimer)
      }, 1000)
    },

    changeEmail () {
      this.codeSent = false
      this.code = ''
      this.error = ''
    },

    async verifyCode () {
      if (!this.codeValid) return
      this.busy = true
      this.error = ''
      try {
        await authClient().verifyEmailCode(this.email, this.code.trim())
        this.codeSent = false
        this.code = ''
        await this.load()
      } catch (error) {
        this.error = errorMessage(error)
      } finally {
        this.busy = false
      }
    },

    async saveProfile () {
      if (!this.profileValid) return
      this.busy = true
      this.error = ''
      try {
        const result = await register(authClient(), {
          firstName: this.firstName.trim(),
          lastName: this.lastName.trim()
        }, storageGet(window.localStorage, INVITATION_KEY))
        this.apply({ state: result.member.status, member: result.member, user: { email: this.account.email }, invitationResult: result.invitationResult })
      } catch (error) {
        this.error = errorMessage(error)
      } finally {
        this.busy = false
      }
    },

    async signOut () {
      await authClient().signOut()
      this.account.member = null
      this.account.email = ''
      this.notice = ''
      this.error = ''
      this.firstName = ''
      this.lastName = ''
      this.clearDetails()
      this.state = 'signed-out'
      if (this.$route.path !== '/caparica') this.$router.push('/caparica').catch(() => {})
    }
  }
}
</script>

<style lang="sass">
.access-gate
  min-height: calc(100vh - 120px)
  background: #00704A
  display: flex
  align-items: flex-start
  justify-content: center
  padding: 48px 16px
  font-family: "Poppins", sans-serif

.access-card
  width: 100%
  max-width: 420px
  background: #eeeeee
  color: #1d1d1d
  border-radius: 24px
  box-shadow: 0 0 8px -5px #000000
  padding: 32px 28px
  text-align: center
  form
    text-align: left
  h1
    font-size: 1.6rem
    line-height: 2rem
    font-weight: 600
    margin: 8px 0 12px
  p
    margin-bottom: 12px
  input
    // iOS Safari zooms the viewport on focus when an input is below 16px.
    font-size: 16px

.access-logo
  width: 64px
  height: 64px

.access-lead, .access-small
  color: #555555

.access-small
  font-size: 0.85rem

.access-note
  background: #e3f2ec
  border-radius: 8px
  padding: 8px 12px

.access-error
  color: #b00020

.access-details
  margin: 16px 0

.access-primary
  background: #00704A
  color: white

.access-google
  background: white
  color: #1d1d1d
  border: 1px solid #c8c8c8

.access-divider
  display: flex
  align-items: center
  margin: 16px 0
  color: #777777
  &::before, &::after
    content: ''
    flex: 1
    border-top: 1px solid #cccccc
  span
    padding: 0 12px
</style>
