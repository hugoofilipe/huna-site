<template>
  <div>
    <h3>Secções mais vistas</h3>
    <p v-if="!stats.sections.length" class="members-muted">Ainda não há utilização registada.</p>
    <div v-else class="members-table">
      <q-markup-table flat dense>
        <thead>
          <tr>
            <th class="text-left">Secção</th>
            <th class="text-right">Tempo</th>
            <th class="text-right">Aberturas</th>
            <th class="text-right">Erros</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="section in stats.sections" :key="section.key">
            <td>{{ sectionName(section) }}</td>
            <td class="text-right">{{ duration(section.time_ms) }}</td>
            <td class="text-right">{{ section.opens }}</td>
            <td class="text-right">{{ section.errors }}</td>
          </tr>
        </tbody>
      </q-markup-table>
    </div>

    <h3>Aberturas por hora (hora de Lisboa)</h3>
    <p v-if="!stats.hours.length" class="members-muted">Ainda não há aberturas.</p>
    <div v-for="item in stats.hours" :key="item.hour" class="row items-center no-wrap q-col-gutter-sm">
      <div class="col-auto member-stats-hour">{{ hourLabel(item.hour) }}</div>
      <div class="col"><q-linear-progress :value="share(item.opens)" size="10px" rounded color="primary" /></div>
      <div class="col-auto member-stats-count">{{ item.opens }}</div>
    </div>

    <h3>Membros por dia</h3>
    <p v-if="!stats.days.length" class="members-muted">Ainda não há visitas.</p>
    <div v-else class="members-table">
      <q-markup-table flat dense>
        <thead>
          <tr>
            <th class="text-left">Dia</th>
            <th class="text-right">Membros</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in stats.days" :key="item.day">
            <td>{{ dayLabel(item.day) }}</td>
            <td class="text-right">{{ item.members }}</td>
          </tr>
        </tbody>
      </q-markup-table>
    </div>
  </div>
</template>

<script>
import { WEATHER_SECTION } from 'src/utils/member-metrics.mjs'

export default {
  name: 'MemberStats',
  props: {
    // What member_stats returns.
    stats: { type: Object, required: true }
  },
  computed: {
    busiestHour () {
      return Math.max(1, ...this.stats.hours.map(item => item.opens))
    }
  },
  methods: {
    sectionName (section) {
      if (section.key === WEATHER_SECTION) return 'Previsão meteorológica'
      // A camera deleted since keeps its anchor.
      return section.title || section.key
    },
    duration (ms) {
      const seconds = Math.round(ms / 1000)
      const minutes = Math.floor(seconds / 60)
      if (!minutes) return seconds + ' s'
      if (minutes < 60) return minutes + ' min ' + (seconds % 60) + ' s'
      return Math.floor(minutes / 60) + ' h ' + (minutes % 60) + ' min'
    },
    hourLabel (hour) {
      return String(hour).padStart(2, '0') + 'h'
    },
    share (opens) {
      return opens / this.busiestHour
    },
    // Already a Lisbon date: reformat it without any time zone conversion.
    dayLabel (day) {
      return day.split('-').reverse().join('/')
    }
  }
}
</script>

<style lang="sass" scoped>
h3
  font-size: 1rem
  line-height: 1.4rem
  font-weight: 600
  margin: 16px 0 8px
.member-stats-hour
  width: 48px
.member-stats-count
  min-width: 48px
  text-align: right
</style>
