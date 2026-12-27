// Addresses of the static algorithm pages (built by
// scripts/vite-plugin-seo-pages.mjs) and the links between them and the app.
// Kept free of page content so the app bundle can import it cheaply.
export const SITE = 'https://algfolded.tobip.ch'

export const LANGS = ['en', 'de', 'fr', 'it'] as const
export type Lang = (typeof LANGS)[number]

// algset id -> URL slug. Published addresses: do not rename them.
export const SLUGS: Record<string, string> = {
  commCorner: 'corner-commutators',
  commEdge: 'edge-commutators',
  twists2: 'corner-2-twists',
  flips2: 'edge-2-flips',
  twists3: '3-twists',
  ltct: 'ltct',
  t2c: 't2c',
  parities: 'parity',
}

const isLang = (l: string): l is Lang => (LANGS as readonly string[]).includes(l)

// English lives at the root, the other languages under their code. Without an
// algset id this is the overview page.
export const pagePath = (lang: string, algsetId?: string): string => {
  const prefix = isLang(lang) && lang !== 'en' ? `/${lang}` : ''
  return `${prefix}/algs/${algsetId ? `${SLUGS[algsetId]}/` : ''}`
}

const PARAM = 'algset'

// Opens the app with this set active.
export const trainPath = (algsetId: string): string => `/?${PARAM}=${algsetId}`

// The set a link asks for, and the address without the request, so that a
// reload does not switch the set again. null when the link names no known set.
export const readTrainLink = (href: string): { algsetId: string; cleaned: string } | null => {
  const url = new URL(href)
  const algsetId = url.searchParams.get(PARAM)
  if (!algsetId || !Object.hasOwn(SLUGS, algsetId)) return null
  url.searchParams.delete(PARAM)
  return { algsetId, cleaned: url.pathname + url.search + url.hash }
}
