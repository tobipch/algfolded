import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import jsonRaw from './vite-plugin-json-raw.mjs'

/**
 * Adds the static algorithm pages, sitemap.xml and robots.txt to the build.
 * The pages come from src/seo/pages.ts and the algsets themselves, which are
 * TypeScript with app aliases, so a short-lived Vite server loads them.
 */
export default function seoPages() {
  const src = fileURLToPath(new URL('../src', import.meta.url))
  return {
    name: 'algfolded:seo-pages',
    apply: 'build',
    async generateBundle() {
      const server = await createServer({
        configFile: false,
        logLevel: 'error',
        appType: 'custom',
        plugins: [jsonRaw()],
        resolve: { alias: { '@': src } },
        server: { middlewareMode: true, hmr: false },
        optimizeDeps: { disabled: true },
      })
      try {
        const { buildPages } = await server.ssrLoadModule('/src/seo/pages.ts')
        const { ALGSETS } = await server.ssrLoadModule('/src/algsets/registry.ts')
        for (const file of await buildPages(ALGSETS)) this.emitFile({ type: 'asset', ...file })
      } finally {
        await server.close()
      }
    },
  }
}
