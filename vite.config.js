import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import jsonRaw from './scripts/vite-plugin-json-raw.mjs'
import seoPages from './scripts/vite-plugin-seo-pages.mjs'

// https://vitejs.dev/config/
export default defineConfig({
  base: '',
  plugins: [vue(), jsonRaw(), seoPages()],
  // which build a downloaded cube log came from (Vercel sets the commit)
  define: {
    __BUILD_SHA__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || 'dev'),
  },
  server: {
    // The API lives in Vercel functions (api/). Run `vercel dev` (port 3000)
    // next to `npm run dev` to get a working backend locally.
    proxy: {
      '/api': 'http://localhost:3000'
    }
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  build: {
    rollupOptions: {
      output: {
        // Split stable vendor code into long-cacheable chunks. cubing is left
        // alone — it already dynamic-imports its heavy 3D/puzzle parts.
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/[\\/]node_modules[\\/](@vue|vue|vue-router|pinia|vue-i18n|@intlify)[\\/]/.test(id)) {
            return 'vue-vendor'
          }
          if (/[\\/]node_modules[\\/](bootstrap|@popperjs)[\\/]/.test(id)) {
            return 'bootstrap'
          }
        }
      }
    }
  }
})
