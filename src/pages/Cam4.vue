<!--
DONE - Alterar tempo da cookie
DONE - Scrollactive (ou tentar usar calss CSS usando focus para ver o active)
DONE - validação pela cookie nao me está a permitir fazer play em todos os videos no momento de carregamento da página (Fixe era fazer o play do primeiro video, depois fazer sempre play do focus juntamente com o anterior e o seguinte, e fazer play sempre que se carregasse no butão)
DONE - Corrigir mobile
DONE Correção de titulos e animações
Corrigur cache porque as novas versões necessitam de force refresh, nao pode ser;
Reduzir o tamanho dos titulos das camaras em MOBILE
Criar um buttao de capture e enviar para whatsapp
Verificar se a password está mesmo a guardar 180 dias

Talves o menu tenha que ter scroll
Corrigir visao landscape (pelo meno remover o header)
versao mobile -> https://www.npmjs.com/package/vue-scroll-picker
criar top ten de captures
criar pagina apos login para mostrar "cam" e "campeonato Padel";
evocar o formulario de contacto
notificaoes como o atalho para desktop, guardar bookmark, banner de publicidade, etc...
user online para uma api
Rating das ondas para uma api - https://quasar.dev/vue-components/rating
Criar vários tipo de user (admin, cam, etc...)
botao para by coffee
banner de publicidade
limpar erros

-->
<template>
  <q-layout view="lhr lpR lFr" class="camera-page bg-white" @scroll="scrollHandler">
    <webcam-sidebar
      v-model="drawer"
      :webcams="webcams"
      :mobile="mobile"
      :expanded-item="expandedItem"
      @go-to-camera="goToCamera($event)"
      @update:expanded-item="expandedItem = $event"
    />
    <q-page-container>
      <div v-if="linksLoading" class="q-pa-md" role="status">A carregar câmaras…</div>
      <div v-if="linksError" class="q-pa-md" role="alert">
        {{ linksError }}
        <q-btn flat no-caps label="Tentar novamente" :disable="linksLoading" @click="getLinks" />
      </div>
      <div v-if="captureError" class="q-pa-md" role="alert">{{ captureError }}</div>
      <div v-if="cameraSwitchError" class="q-pa-md" role="alert">{{ cameraSwitchError }}</div>
      <div v-if="showWeather" class="weather-widget q-pa-md">
        <div v-if="weatherWidgetError" role="alert">
          Não foi possível carregar a previsão meteorológica.
          <q-btn flat no-caps label="Tentar novamente" @click="loadWeatherWidget" />
        </div>
        <bestweather-forecast
          location="Caparica"
          latitude="38.6175"
          longitude="-9.191389"
          density="detailed"
          layout="auto"
          lang="pt"
          theme="dark"
          data-source="live"
          max-days="4"
        ></bestweather-forecast>
      </div>
      <div class="camera-sections">
        <webcam-item
          v-for="(beach, index) in webcams"
          :key="beach.anchor"
          :beach="beach"
          :index="index"
          :mobile="mobile"
          :video-options="videoOptions"
          :has-previous="hasCamera(index, -1)"
          :has-next="hasCamera(index, 1)"
          :displayed-camera="displayedCamera(index)"
          :fullscreen-controls-auto-hide="fullscreenControlsAutoHide"
          @copy-url="copyURL($event)"
          @capture-image="captureImage"
          @previous-camera="navigateCamera($event, -1)"
          @next-camera="navigateCamera($event, 1)"
          @fullscreen-change="onFullscreenChange"
          @playback-intent="cancelDeepLink"
          @stream-error="onStreamError"
          ref="webcamItems"
        />
      </div>

      <q-dialog v-model="showDialog">
        <q-card class="bg-white text-black q-pa-md" style="width: 700px; max-width: 80vw;">
          <q-toolbar class="row items-center">
            <q-avatar size=70px style="height: auto;">
              <img src="icons/android-chrome-192x192.png" alt="Huna logo">
            </q-avatar>
            <q-toolbar-title><span class="text-weight-bold text-h5">Link copiado com sucesso</span></q-toolbar-title>
          </q-toolbar>
          <q-card-section class="text-h6">
            <span class="text-h6">Atenção:</span> Apenas deverás partilhar esta página com surfistas e pseudo-surfistas, que saibam partilhar ondas e momentos especiais. Não te esqueças, a amizade é o mais importante de tudo.
          </q-card-section>
          <q-card-actions align="right">
              <q-btn flat label="Eu entendi" color="black" v-close-popup />
            </q-card-actions>
        </q-card>
      </q-dialog>

      <ad-dialog v-if="realEstateAdPopup" v-model="showAdDialog" :mobile="mobile" />

      <q-page-sticky position="bottom-right" :offset="[4, 12]">
        <div class="q-mini-drawer-hide">
          <q-btn
            round
            unelevated
            :icon="drawer ? 'chevron_right' : 'chevron_left'"
            :aria-label="drawer ? 'Fechar menu de câmaras' : 'Abrir menu de câmaras'"
            @click="drawer = !drawer"
          />
        </div>
      </q-page-sticky>

    </q-page-container>
  </q-layout>
</template>

<script>
import AdDialog from 'components/AdDialog.vue'
import WebcamItem from 'components/WebcamItem.vue'
import WebcamSidebar from 'components/WebcamSidebar.vue'
import { features } from 'src/config/features.mjs'
import { CAMERA_LIST_QUERY, loadCameraLinks } from 'src/utils/camera-links.mjs'
import { authClient } from 'src/utils/auth-client.mjs'
import { loadWeatherWidget } from 'src/utils/weather-widget.mjs'
import { findCamera } from 'src/utils/camera-navigation.mjs'
import { copyText } from 'src/utils/clipboard.mjs'
import { isCaparicaPath, cameraAnchorFromHash } from 'src/utils/camera-route.mjs'
import {
  WEATHER_SECTION, FLUSH_INTERVAL_MS, createMemberMetrics, deviceCategory, visibleSection, isStreamFailure
} from 'src/utils/member-metrics.mjs'

const DEEP_LINK_READY_FRAMES = 10
const POSITION_CORRECTION_MS = 5000
const POSITION_TOLERANCE = 2
const AD_POPUP_DELAY_MS = 10000

export default {
  name: 'Cam4',
  components: {
    AdDialog,
    WebcamItem,
    WebcamSidebar
  },
  inject: {
    account: { default: null },
    cameraLayout: { default: () => ({ clearance: 0, height: 0 }) }
  },
  methods: {
    async getLinks () {
      // This is mount/retry only: never replace index-based playback state in a loaded page.
      if (this.cameraDisposed || this.webcamsLoaded) return
      if (this._linksRequest) this._linksRequest.abort()
      const request = new AbortController()
      this._linksRequest = request
      this.linksLoading = true
      this.linksError = ''
      try {
        const cameras = await loadCameraLinks(this.cameraListRequest, { signal: request.signal })
        if (this.cameraDisposed || this._linksRequest !== request) return
        this.webcams = cameras
        this.webcamsLoaded = true
        this.resumePendingDeepLink()
        if (this._metrics) this.$nextTick(this.scheduleMetricsUpdate)
      } catch (error) {
        if (!this.cameraDisposed && this._linksRequest === request) this.linksError = 'Não foi possível carregar as câmaras. Tenta novamente.'
      } finally {
        if (!this.cameraDisposed && this._linksRequest === request) {
          this.linksLoading = false
          this._linksRequest = null
        }
      }
    },
    cameraListRequest () {
      return authClient().restRequest('cameras', CAMERA_LIST_QUERY)
    },
    iconSelect (type) {
      if (type === 'previsoes') {
        return 'img:/icons/analytics.svg'
      } else {
        return 'img:/icons/beach.svg'
      }
    },
    async copyURL (anchor) {
      try {
        this.copiedUrl = window.location.origin + this.$route.path + '#' + anchor
        await copyText(this.copiedUrl)
        this.showDialog = true
      } catch ($e) {
        alert('Não foi possível copiar o link.')
      }
    },
    scrollHandler () {
      this.scheduleMetricsUpdate()
      if (this.cameraDisposed || this.fsComponentIndex >= 0) return
      if (this.navigationTarget >= 0) {
        clearTimeout(this._navigationTimer)
        this._navigationTimer = setTimeout(this.cancelNavigation, 180)
        return
      }
      const current = this.webcams[this.activeCameraIndex]
      const currentElement = current && document.getElementById(current.anchor)
      const activeIndex = currentElement && this.isInViewport(currentElement)
        ? this.activeCameraIndex
        : this.webcams.findIndex(item => {
          const element = document.getElementById(item.anchor)
          return element && this.isInViewport(element)
        })
      // Only change playback when entering/leaving a camera. Scroll events must
      // not override a user's play/pause click on the current camera.
      if (activeIndex === this.activeCameraIndex) return
      this.selectCamera(activeIndex)
    },
    videoAt (index) {
      const component = this.$refs.webcamItems && this.$refs.webcamItems[index]
      return component && component.$refs.video
    },
    selectCamera (activeIndex, { play = true } = {}) {
      this.activeCameraIndex = activeIndex
      this.webcams.forEach((item, index) => {
        const navBar = document.getElementsByClassName(item.anchor)[0]
        if (navBar) navBar.classList.toggle('btn_active', index === activeIndex)
        const video = this.videoAt(index)
        if (video) {
          if (index === activeIndex && play) video.play()
          else video.pause()
        }
      })
    },
    start () {
      // console.log('start')
      const video = this.$refs.webcamItems && this.$refs.webcamItems[0].$refs.video
      if (video) video.play()
    },
    isInViewport (element) {
      const rect = element.getBoundingClientRect()
      return rect.bottom > this.cameraLayout.clearance && rect.top < window.innerHeight
    },
    isMobile () {
      if (window.innerWidth <= 760) {
        this.mobile = true
        // console.log('mobile foo TRUE')
      } else {
        this.mobile = false
        // console.log('mobile foo FALSE')
      }
    },
    findCamera (index, step, fullscreen = false) {
      return findCamera(this.webcams, index, step, fullscreen)
    },
    goToCamera (anchor, deepLink = null) {
      const index = this.webcams.findIndex(camera => camera.anchor === anchor)
      if (index < 0 || this.cameraDisposed) return
      // Any navigation that is not the deep-link request itself supersedes it.
      if (!deepLink) this.cancelDeepLink()
      const token = ++this.navigationToken
      this.armNavigationGuard(index)
      // Explicit selection always plays the requested camera, including a
      // paused/reselected card, even when the previous card is still visible.
      this.selectCamera(index)
      if (this.mobile) this.drawer = false
      this.$nextTick(() => {
        if (this.cameraDisposed || this.navigationToken !== token || this.navigationTarget !== index) return
        if (deepLink && !this.isCurrentDeepLink(deepLink)) return
        const element = document.getElementById(anchor)
        if (element) {
          // Scrolling upward can reveal the header before arrival. Reserve its
          // measured full height; landscape with no toolbar measures zero.
          const top = window.pageYOffset + element.getBoundingClientRect().top - this.cameraLayout.height
          window.scrollTo({ top, behavior: 'smooth' })
          if (deepLink) this.startPositionCorrection(deepLink, index, this.clampScroll(top))
        }
      })
    },
    armNavigationGuard (index) {
      this.cancelNavigation()
      this.navigationTarget = index
      this._navigationTimer = setTimeout(this.cancelNavigation, 2000)
    },
    clampScroll (requested) {
      const maximum = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      return Math.max(0, Math.min(requested, maximum))
    },
    cameraDestination (element) {
      return this.clampScroll(window.pageYOffset + element.getBoundingClientRect().top - this.cameraLayout.height)
    },
    requestDeepLink () {
      this.cancelDeepLink()
      const anchor = cameraAnchorFromHash(this.$route.hash)
      if (!anchor) return
      this.pendingDeepLink = { id: this.deepLinkId, anchor, started: false, frame: null }
      this.resumePendingDeepLink()
    },
    isCurrentDeepLink (request) {
      return !this.cameraDisposed && !!request && request.id === this.deepLinkId
    },
    cancelDeepLink () {
      this.deepLinkId += 1
      const request = this.pendingDeepLink
      if (request && request.frame !== null) window.cancelAnimationFrame(request.frame)
      this.pendingDeepLink = null
      this.stopPositionCorrection()
    },
    resumePendingDeepLink () {
      const request = this.pendingDeepLink
      if (!this.webcamsLoaded || !this.isCurrentDeepLink(request) || request.started) return
      if (!this.webcams.some(camera => camera.anchor === request.anchor)) {
        this.pendingDeepLink = null
        return
      }
      // A hash change never disturbs fullscreen; it stays pending until the
      // fullscreen exit and source restoration have finished.
      if (this.fsComponentIndex >= 0 || this.fsRestoring) return
      request.started = true
      this.$nextTick(() => this.completeDeepLink(request, 0))
    },
    completeDeepLink (request, attempt) {
      if (!this.isCurrentDeepLink(request)) return
      request.frame = null
      if (this.fsComponentIndex >= 0 || this.fsRestoring) {
        request.started = false
        return
      }
      const index = this.webcams.findIndex(camera => camera.anchor === request.anchor)
      if (index < 0) {
        this.pendingDeepLink = null
        return
      }
      if (!this.isCameraRendered(index) && attempt < DEEP_LINK_READY_FRAMES) {
        request.frame = window.requestAnimationFrame(() => this.completeDeepLink(request, attempt + 1))
        return
      }
      this.pendingDeepLink = null
      this.goToCamera(request.anchor, request)
    },
    isCameraRendered (index) {
      const item = this.$refs.webcamItems && this.$refs.webcamItems[index]
      return !!item && !!document.getElementById(this.webcams[index].anchor) &&
        (this.webcams[index].type === 'previsoes' || !!item.$refs.video)
    },
    startPositionCorrection (request, index, destination) {
      this.stopPositionCorrection()
      const state = { request, index, destination, frame: null, timer: null, observer: null, unwatch: null }
      const check = () => {
        state.frame = null
        this.correctPosition(state)
      }
      const schedule = () => {
        if (state.frame === null) state.frame = window.requestAnimationFrame(check)
      }
      if (typeof ResizeObserver !== 'undefined') {
        state.observer = new ResizeObserver(schedule)
        const watched = [document.documentElement, this.$el && this.$el.querySelector && this.$el.querySelector('.weather-widget'), document.getElementById(this.webcams[index].anchor)]
        for (const element of watched) if (element) state.observer.observe(element)
      }
      state.unwatch = this.$watch(() => this.cameraLayout.height, schedule)
      state.timer = setTimeout(() => this.stopPositionCorrection(state), POSITION_CORRECTION_MS)
      this._correction = state
    },
    correctPosition (state) {
      if (this._correction !== state) return
      if (!this.isCurrentDeepLink(state.request)) return this.stopPositionCorrection(state)
      const camera = this.webcams[state.index]
      const element = camera && document.getElementById(camera.anchor)
      if (!element) return
      const destination = this.cameraDestination(element)
      if (Math.abs(destination - state.destination) < POSITION_TOLERANCE) return
      state.destination = destination
      // Reposition only: no selection or playback change, and the guard keeps
      // passive scroll handling from reselecting cameras on the way.
      this.armNavigationGuard(state.index)
      window.scrollTo({ top: destination, behavior: 'auto' })
    },
    stopPositionCorrection (state = this._correction) {
      if (!state) return
      if (this._correction === state) this._correction = null
      clearTimeout(state.timer)
      if (state.frame !== null) window.cancelAnimationFrame(state.frame)
      if (state.observer) state.observer.disconnect()
      if (state.unwatch) state.unwatch()
      state.frame = null
      state.timer = null
      state.observer = null
      state.unwatch = null
    },
    cancelNavigation () {
      clearTimeout(this._navigationTimer)
      this.navigationTarget = -1
      this.scheduleMetricsUpdate()
    },
    onNavigationEnd () {
      const camera = this.webcams[this.navigationTarget]
      const element = camera && document.getElementById(camera.anchor)
      if (!element) return
      if (Math.abs(window.pageYOffset - this.cameraDestination(element)) < POSITION_TOLERANCE) this.cancelNavigation()
    },
    onNavigationInput (event) {
      if (event.type !== 'keydown' || ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
        this.cancelDeepLink()
        this.cancelNavigation()
      }
    },
    displayedCamera (index) {
      return this.webcams[this.fsComponentIndex === index ? this.fsCameraIndex : index]
    },
    hasCamera (index, step) {
      const fullscreen = this.fsComponentIndex === index
      return this.findCamera(fullscreen ? this.fsCameraIndex : index, step, fullscreen) >= 0
    },
    onFullscreenChange ({ index, isFullscreen }) {
      if (this.cameraDisposed) return
      const video = this.videoAt(index)
      if (!video) return
      const playback = video.getPlaybackIntent()
      this.fsSession += 1
      this.fsQueue = []
      this.fsRestoring = false
      this.cancelNavigation()
      if (isFullscreen) {
        this.stopPositionCorrection()
        video.cancelSourceChange()
        this.fsComponentIndex = index
        this.fsCameraIndex = index
        this.selectCamera(index, { play: playback })
        this.scheduleMetricsUpdate()
      } else if (this.fsComponentIndex === index) {
        this.fsComponentIndex = -1
        this.fsCameraIndex = -1
        video.cancelSourceChange()
        // Both the button and Escape use this restoration path. Preserve the
        // user's current pause/play intent, not the incidental loading pause.
        const camera = this.webcams[index]
        const session = this.fsSession
        this.fsRestoring = true
        Promise.resolve(video.restoreSource(camera.src, camera.type, { play: playback })).catch(error => {
          if (!this.cameraDisposed && session === this.fsSession && error.code !== 'SOURCE_CHANGE_CANCELLED') {
            this.cameraSwitchError = 'Não foi possível restaurar esta câmara.'
            if (isStreamFailure(error)) this.recordStreamError(camera.anchor)
          }
        }).then(() => {
          if (this.cameraDisposed || session !== this.fsSession || !this.fsRestoring) return
          this.fsRestoring = false
          this.resumePendingDeepLink()
        })
        if (this.adPopupPending) {
          this.adPopupPending = false
          this.showAdDialog = true
        }
        this.scheduleMetricsUpdate()
      }
    },
    navigateCamera (index, step) {
      if (this.fsComponentIndex === index) {
        this.fsQueue.push(step)
        this.processFullscreenQueue()
        return
      }
      const target = this.findCamera(index, step)
      if (target >= 0) {
        this.goToCamera(this.webcams[target].anchor)
      }
    },
    async processFullscreenQueue () {
      const session = this.fsSession
      if (this.processingFullscreenSession === session || this.cameraDisposed) return
      this.processingFullscreenSession = session
      const componentIndex = this.fsComponentIndex
      try {
        while (this.fsQueue.length && session === this.fsSession && this.fsComponentIndex >= 0 && !this.cameraDisposed) {
          const target = this.findCamera(this.fsCameraIndex, this.fsQueue.shift(), true)
          if (target < 0) continue
          const camera = this.webcams[target]
          const video = this.videoAt(componentIndex)
          if (!video) break
          try {
            await video.changeCameraSource(camera.src, camera.type, { play: video.getPlaybackIntent() })
            if (session !== this.fsSession || this.cameraDisposed) break
            this.fsCameraIndex = target
            this.cameraSwitchError = ''
            this.scheduleMetricsUpdate()
          } catch (error) {
            if (session !== this.fsSession || this.cameraDisposed) break
            // The player rolls back transactionally; the committed identity
            // stays on the previous feed. Drop queued retries after a failure.
            this.fsQueue = []
            if (isStreamFailure(error)) this.recordStreamError(camera.anchor)
            if (error.code !== 'SOURCE_CHANGE_CANCELLED') this.cameraSwitchError = 'Não foi possível mudar de câmara. A câmara anterior foi restaurada.'
          }
        }
      } finally {
        if (this.processingFullscreenSession === session) this.processingFullscreenSession = null
        if (!this.cameraDisposed && session === this.fsSession && this.fsQueue.length && this.fsComponentIndex >= 0) this.processFullscreenQueue()
      }
    },
    async captureImage (index) {
      this.captureError = ''
      try {
        const video = this.videoAt(index)
        if (!video || video.sourceChanging) return
        const camera = this.displayedCamera(index)
        const blob = await video.captureFrame()
        if (!blob) throw new Error('No frame available')
        if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
          try {
            await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })])
            return
          } catch (error) {
            // Clipboard requires HTTPS and browser permission; offer a download instead.
          }
        }
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = camera.anchor + '.png'
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      } catch (error) {
        this.captureError = 'Não foi possível capturar a imagem desta câmara.'
      }
    },
    async loadWeatherWidget () {
      this.weatherWidgetError = false
      try {
        await loadWeatherWidget()
      } catch (error) {
        this.weatherWidgetError = true
      }
    },
    // Usage metrics only read the page: they never scroll or change playback.
    startMetrics () {
      const member = this.account && this.account.member
      if (!member) return
      this._metrics = createMemberMetrics({
        send: (events, options) => authClient().rpc('record_member_event', { p_events: events }, { ...options, userId: member.id }),
        device: deviceCategory(navigator),
        now: () => window.performance.now(),
        visible: document.visibilityState !== 'hidden'
      })
      this._metrics.pageView()
      this._metrics.flush()
      this._metricsTimer = setInterval(() => {
        this.updateMetricsSection()
        this._metrics.flush()
      }, FLUSH_INTERVAL_MS)
      document.addEventListener('visibilitychange', this.onVisibilityChange)
      window.addEventListener('pagehide', this.onPageHide)
      window.addEventListener('pageshow', this.onVisibilityChange)
      window.addEventListener('resize', this.scheduleMetricsUpdate)
      if (typeof ResizeObserver !== 'undefined' && this.$el) {
        this._metricsObserver = new ResizeObserver(this.scheduleMetricsUpdate)
        this._metricsObserver.observe(this.$el)
      }
      this.scheduleMetricsUpdate()
    },
    stopMetrics () {
      const metrics = this._metrics
      if (!metrics) return
      metrics.setVisible(false)
      metrics.flush({ keepalive: true })
      this._metrics = null
      clearInterval(this._metricsTimer)
      if (this._metricsFrame) window.cancelAnimationFrame(this._metricsFrame)
      this._metricsFrame = null
      if (this._metricsObserver) this._metricsObserver.disconnect()
      document.removeEventListener('visibilitychange', this.onVisibilityChange)
      window.removeEventListener('pagehide', this.onPageHide)
      window.removeEventListener('pageshow', this.onVisibilityChange)
      window.removeEventListener('resize', this.scheduleMetricsUpdate)
    },
    onPageHide () {
      if (!this._metrics) return
      this._metrics.setVisible(false)
      this._metrics.flush({ keepalive: true })
    },
    onVisibilityChange () {
      if (!this._metrics) return
      if (document.visibilityState === 'hidden') return this.onPageHide()
      this._metrics.setVisible(true)
      this.scheduleMetricsUpdate()
    },
    // Waits for the next frame, when scroll and layout changes have settled.
    scheduleMetricsUpdate () {
      if (!this._metrics || this._metricsFrame) return
      this._metricsFrame = window.requestAnimationFrame(() => {
        this._metricsFrame = null
        this.updateMetricsSection()
      })
    },
    updateMetricsSection () {
      // Nothing is met in a hidden tab, and sections passed on the way to a
      // chosen camera are not visits.
      if (!this._metrics || document.visibilityState === 'hidden' || (this.fsComponentIndex < 0 && this.navigationTarget >= 0)) return
      let key = null
      let index = this.fsComponentIndex
      if (index >= 0) {
        // Fullscreen shows the committed feed, whatever the card underneath is.
        const camera = this.webcams[this.fsCameraIndex]
        key = camera ? camera.anchor : null
      } else {
        key = this.sectionOnScreen()
        index = this.webcams.findIndex(camera => camera.anchor === key)
      }
      this._metrics.setSection(key)
      const video = index >= 0 && this.videoAt(index)
      if (video && video.streamFailed) this.recordStreamError(key)
    },
    sectionOnScreen () {
      const targets = []
      const add = (key, element) => {
        if (element) targets.push({ key, rect: element.getBoundingClientRect() })
      }
      add(WEATHER_SECTION, this.$el && this.$el.querySelector('.weather-widget'))
      for (const camera of this.webcams) add(camera.anchor, document.getElementById(camera.anchor))
      const selected = this.webcams[this.activeCameraIndex]
      return visibleSection(targets, {
        top: this.cameraLayout.clearance,
        bottom: window.innerHeight,
        selected: selected ? selected.anchor : null,
        current: this._metrics.section
      })
    },
    // A failure counts when the member meets it: on the camera on screen, or
    // one they asked to play. Cameras loading out of sight wait until then.
    onStreamError ({ index, userInitiated }) {
      if (!this._metrics) return
      const camera = this.displayedCamera(index)
      if (!camera) return
      if (userInitiated || (document.visibilityState !== 'hidden' && camera.anchor === this._metrics.section)) {
        this.recordStreamError(camera.anchor)
      }
    },
    recordStreamError (anchor) {
      if (this._metrics && this._metrics.streamError(anchor)) this._metrics.flush()
    },
    openAdPopup () {
      this._adTimer = null
      if (this.cameraDisposed) return
      // Never cover a camera in fullscreen: onFullscreenChange shows it afterwards.
      if (this.fsComponentIndex >= 0) {
        this.adPopupPending = true
        return
      }
      this.showAdDialog = true
    }
  },
  created () {
    this.requestDeepLink()
  },
  beforeMount () {
    this.getLinks()
    this.isMobile()
  },
  mounted () {
    window.addEventListener('resize', this.isMobile)
    window.addEventListener('scrollend', this.onNavigationEnd)
    window.addEventListener('wheel', this.onNavigationInput, { passive: true })
    window.addEventListener('touchstart', this.onNavigationInput, { passive: true })
    window.addEventListener('keydown', this.onNavigationInput)
    if (this.realEstateAdPopup) this._adTimer = setTimeout(this.openAdPopup, AD_POPUP_DELAY_MS)
    this.startMetrics()
  },
  beforeDestroy () {
    this.stopMetrics()
    this.cameraDisposed = true
    clearTimeout(this._adTimer)
    if (this._linksRequest) this._linksRequest.abort()
    this.cancelDeepLink()
    this.cancelNavigation()
    window.removeEventListener('resize', this.isMobile)
    window.removeEventListener('scrollend', this.onNavigationEnd)
    window.removeEventListener('wheel', this.onNavigationInput)
    window.removeEventListener('touchstart', this.onNavigationInput)
    window.removeEventListener('keydown', this.onNavigationInput)
    const video = this.videoAt(this.fsComponentIndex)
    if (video) video.cancelSourceChange({ rollback: false })
    this.fsSession += 1
    this.fsQueue = []
    this.fsComponentIndex = -1
    this.fsCameraIndex = -1
  },
  watch: {
    $route (to, from) {
      if (to.path !== from.path || to.hash !== from.hash) this.requestDeepLink()
    },
    showWeather: {
      immediate: true,
      handler (visible) {
        if (visible) this.loadWeatherWidget()
      }
    }
  },
  computed: {
    fullscreenControlsAutoHide () {
      return isCaparicaPath(this.$route.path)
    },
    showWeather () {
      return isCaparicaPath(this.$route.path)
    }
  },
  data () {
    return {
      showDialog: false,
      realEstateAdPopup: features.realEstateAdPopup === true,
      showAdDialog: false,
      adPopupPending: false,
      weatherWidgetError: false,
      captureError: '',
      cameraSwitchError: '',
      fsComponentIndex: -1,
      fsCameraIndex: -1,
      fsSession: 0,
      fsQueue: [],
      processingFullscreenSession: null,
      activeCameraIndex: -1,
      navigationTarget: -1,
      navigationToken: 0,
      deepLinkId: 0,
      pendingDeepLink: null,
      webcamsLoaded: false,
      linksLoading: false,
      linksError: '',
      fsRestoring: false,
      cameraDisposed: false,
      key: 0,
      drawer: false,
      expandedItem: null,
      mobile: true,
      videoOptions: {
        controls: true,
        muted: 'muted'
      },
      webcams: []
    }
  }
}
</script>

<style lang="sass">

.camera-page .camera-sections
  padding-top: 16px
  h4
    margin: 10px
.camera-page .q-page-sticky
  z-index: 3100
  .q-btn
    background: #ffa000
.camera-page .sidebar
  .q-drawer
    top: var(--camera-header-clearance, 0px)
</style>
