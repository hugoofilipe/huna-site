<template>
  <q-layout view="hHh lpR fFf" lang="pt-PT">
    <q-header class="bg-black text-white">
      <q-toolbar class="legal-width">
        <router-link to="/" class="legal-home" aria-label="Página inicial da Huna">
          <img src="/images/huna.svg" alt="" width="90">
          <span>Página inicial</span>
        </router-link>
      </q-toolbar>
    </q-header>
    <q-page-container>
      <router-view class="legal-width legal-document" />
    </q-page-container>
    <footer class="legal-width q-pb-lg">
      <nav class="legal-links" aria-label="Informação legal">
        <router-link to="/politica-de-privacidade" exact>Política de Privacidade</router-link>
        <router-link to="/termos-de-utilizacao" exact>Termos de Utilização</router-link>
      </nav>
    </footer>
  </q-layout>
</template>

<style lang="sass" scoped>
.legal-width
  width: 100%
  max-width: 760px
  margin: 0 auto
  padding-left: 20px
  padding-right: 20px

.legal-home
  display: inline-flex
  align-items: center
  gap: 16px
  min-height: 56px
  color: inherit

.legal-document
  padding-top: 40px
  padding-bottom: 24px
  font-size: 1rem
  line-height: 1.65
  overflow-wrap: break-word

  ::v-deep h1
    margin: 0 0 24px
    font-size: clamp(2rem, 6vw, 3rem)
    line-height: 1.15

  ::v-deep h2
    margin: 28px 0 8px
    font-size: 1.25rem
    line-height: 1.35
    font-weight: 700

  ::v-deep a
    color: inherit

.legal-links
  display: flex
  flex-wrap: wrap
  gap: 8px 20px
  border-top: 1px solid currentColor
  padding-top: 16px

  a
    color: inherit

  .router-link-exact-active
    font-weight: 700
</style>
