<template>
  <dl class="member-answers">
    <div v-for="answer in answers" :key="answer.label">
      <dt>{{ answer.label }}</dt>
      <dd>{{ answer.value }}</dd>
    </div>
  </dl>
</template>

<script>
import { answerList } from 'src/utils/member-details.mjs'

export default {
  name: 'MemberAnswers',
  props: {
    details: { type: Object, required: true }
  },
  computed: {
    answers () {
      return answerList(this.details)
    }
  }
}
</script>

<style lang="sass">
.member-answers
  margin: 8px 0 0
  max-width: 560px
  white-space: normal
  dt
    display: inline
    color: #666666
    &::after
      content: ': '
  dd
    display: inline
    margin: 0
    white-space: pre-line
    overflow-wrap: anywhere
</style>
