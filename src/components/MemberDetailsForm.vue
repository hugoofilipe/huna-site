<template>
  <form class="details-form" novalidate @submit.prevent="save">
    <q-input
      v-model="form.instagram"
      outlined
      label="Instagram (opcional)"
      placeholder="@utilizador"
      autocapitalize="off"
      autocorrect="off"
      spellcheck="false"
      maxlength="200"
      :disable="saving"
      :error="!!errors.instagram"
      :error-message="errors.instagram"
    />
    <q-input
      v-model="form.phone"
      outlined
      type="tel"
      label="Telemóvel (opcional)"
      autocomplete="tel"
      maxlength="20"
      :disable="saving"
      :error="!!errors.phone"
      :error-message="errors.phone"
    />

    <fieldset :disabled="saving">
      <legend>Como conheceste a Huna?</legend>
      <q-option-group v-model="form.source" type="radio" color="secondary" :options="sources" :disable="saving" />
      <p v-if="errors.source" class="details-error">{{ errors.source }}</p>
      <q-input
        v-if="form.source === 'other'"
        v-model="form.sourceOther"
        outlined
        label="Qual?"
        maxlength="100"
        :disable="saving"
        :error="!!errors.sourceOther"
        :error-message="errors.sourceOther"
      />
    </fieldset>

    <q-input
      v-model="form.referredBy"
      outlined
      label="Quem te falou de nós? (opcional)"
      hint="Nome da pessoa, escola ou loja"
      maxlength="100"
      class="q-mb-md"
      :disable="saving"
    />

    <fieldset :disabled="saving">
      <legend>Que relação tens com a Caparica?</legend>
      <q-option-group v-model="form.relation" type="radio" color="secondary" :options="relations" :disable="saving" />
      <p v-if="errors.relation" class="details-error">{{ errors.relation }}</p>
    </fieldset>

    <fieldset :disabled="saving">
      <legend>Para que queres ver as câmaras?</legend>
      <q-option-group v-model="form.purposes" type="checkbox" color="secondary" :options="purposes" :disable="saving" />
      <p v-if="errors.purposes" class="details-error">{{ errors.purposes }}</p>
      <q-input
        v-if="form.purposes.includes('other')"
        v-model="form.purposeOther"
        outlined
        label="O quê?"
        maxlength="100"
        :disable="saving"
        :error="!!errors.purposeOther"
        :error-message="errors.purposeOther"
      />
    </fieldset>

    <div class="details-question">Queres dizer-nos mais alguma coisa? (opcional)</div>
    <q-input
      v-model="form.notes"
      outlined
      type="textarea"
      rows="3"
      aria-label="Queres dizer-nos mais alguma coisa? (opcional)"
      maxlength="1000"
      :disable="saving"
    />

    <p v-if="error" role="alert" class="details-error q-mt-md">{{ error }}</p>
    <q-btn type="submit" no-caps unelevated class="access-primary full-width q-mt-md" label="Enviar respostas" :loading="saving" />
    <q-btn flat no-caps class="full-width q-mt-sm" label="Cancelar" :disable="saving" @click="$emit('cancel')" />
  </form>
</template>

<script>
import { authClient } from 'src/utils/auth-client.mjs'
import { errorMessage } from 'src/utils/camera-access.mjs'
import { PURPOSES, RELATIONS, SOURCES, detailsArgs, detailsErrors, detailsForm } from 'src/utils/member-details.mjs'

export default {
  name: 'MemberDetailsForm',
  props: {
    details: { type: Object, default: null }
  },
  data () {
    return {
      // A copy: later changes to the prop never overwrite what is being typed.
      form: detailsForm(this.details),
      tried: false,
      saving: false,
      error: ''
    }
  },
  computed: {
    errors () {
      return this.tried ? detailsErrors(this.form) : {}
    }
  },
  created () {
    this.sources = SOURCES
    this.relations = RELATIONS
    this.purposes = PURPOSES
  },
  methods: {
    async save () {
      if (this.saving) return
      this.tried = true
      this.error = ''
      if (Object.keys(detailsErrors(this.form)).length) {
        this.error = 'Verifica as respostas assinaladas.'
        return
      }
      this.saving = true
      try {
        this.$emit('saved', await authClient().rpc('save_member_details', detailsArgs(this.form)))
      } catch (error) {
        // Approved or refused meanwhile: the gate shows the new state.
        if (error.message === 'not_pending') this.$emit('not-pending')
        else this.error = errorMessage(error)
      } finally {
        this.saving = false
      }
    }
  }
}
</script>

<style lang="sass">
.details-form
  text-align: left
  fieldset
    border: 0
    margin: 0 0 16px
    padding: 0
    min-width: 0
  legend, .details-question
    padding: 0
    font-weight: 600
  .details-question
    margin-bottom: 8px
  textarea
    font-size: 16px

.details-error
  color: #b00020
</style>
