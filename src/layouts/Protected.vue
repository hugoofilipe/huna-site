<template>
  <q-layout view="hHh lpR fFf" :style="{ '--camera-header-clearance': cameraLayout.clearance + 'px' }">
    <main-menu />
    <q-page-container>
      <access-gate>
        <router-view />
      </access-gate>
    </q-page-container>
    <!-- <footer-main /> -->
  </q-layout>
</template>

<script>
import MainMenu from 'components/MainMenu.vue'
import AccessGate from 'components/AccessGate.vue'
import { observeHeaderClearance } from 'src/utils/header-clearance.mjs'
// import footerMain from 'src/components/Footer.vue'

export default {
  name: 'Protected',
  components: { MainMenu, AccessGate },
  provide () {
    return { cameraLayout: this.cameraLayout }
  },
  data () {
    return {
      cameraLayout: { clearance: 0, height: 0 }
    }
  },
  mounted () {
    const header = this.$el.querySelector('.q-header')
    if (header) {
      this._stopHeaderObserver = observeHeaderClearance(header, (clearance, height) => {
        this.cameraLayout.clearance = clearance
        this.cameraLayout.height = height
      })
    }
  },
  beforeDestroy () {
    if (this._stopHeaderObserver) this._stopHeaderObserver()
  }
}
</script>
