<script setup>
import {RouterLink, useRoute} from 'vue-router'
import {computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {ALGSETS} from '@/algsets/registry'
import {pagePath} from '@/seo/paths'

const route = useRoute()
const {locale} = useI18n()

// Everywhere except the timer. On a phone the timer is started by tapping the
// screen, and the footer would sit right in that tap zone -- a mistap between
// solves would navigate out of the session. (A tap during a *running* solve is
// already harmless: the timer's document-level touchstart handler calls
// preventDefault, which swallows the click.)
const visible = computed(() => route.name !== 'timer')
</script>

<template>
  <!-- Imprint and privacy have to be reachable from every page, not just from
       the select view's info accordion, so this sits outside the router view. -->
  <footer v-if="visible" class="app-footer text-body-secondary small">
    <!-- Plain links: the lists are static pages outside the app. The landing
         view names every set, so that search engines find each page from here. -->
    <nav v-if="route.name === 'select'" class="app-footer-lists" :aria-label="$t('footer.alg_lists')">
      <a v-for="s in ALGSETS" :key="s.id" :href="pagePath(locale, s.id)" class="app-footer-link">{{ $t(s.name) }}</a>
    </nav>
    <a :href="pagePath(locale)" class="app-footer-link">{{ $t('footer.alg_lists') }}</a>
    <span class="app-footer-sep" aria-hidden="true">·</span>
    <RouterLink to="/imprint" class="app-footer-link">{{ $t('legal.imprint') }}</RouterLink>
    <span class="app-footer-sep" aria-hidden="true">·</span>
    <RouterLink to="/privacy" class="app-footer-link">{{ $t('legal.privacy') }}</RouterLink>
  </footer>
</template>

<style scoped>
.app-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem var(--app-gutter) 1rem;
}
.app-footer-lists {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.25rem 1rem;
  width: 100%;
}
.app-footer-link {
  color: inherit;
  text-decoration: none;
}
.app-footer-link:hover, .app-footer-link:focus-visible {
  text-decoration: underline;
}
.app-footer-sep {
  opacity: 0.5;
}
</style>
