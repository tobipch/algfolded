import type { AlgCase, Algset } from '@/algsets/types'
import { DEFAULT_CORNER_BUFFER_ORDER, DEFAULT_EDGE_BUFFER_ORDER, SPEFFZ } from '@/algsets/commutators'
import { LANGS, SITE, pagePath, trainPath, type Lang } from './paths'
import { TEXT } from './content'

// Builds the static algorithm pages, the sitemap and robots.txt as strings.
// The app itself is one address whose content only exists after JavaScript has
// run, so without these pages a search engine has nothing to rank for
// "LTCT algorithms" or "corner commutators".

export interface OutputFile {
  fileName: string
  source: string
}

export interface LoadedSet {
  set: Algset
  cases: AlgCase[]
}

const LANG_NAMES: Record<Lang, string> = { en: 'English', de: 'Deutsch', fr: 'Français', it: 'Italiano' }
const COMMUTATOR_SETS = ['commCorner', 'commEdge']

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const fill = (s: string, values: Record<string, string | number>): string =>
  s.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? String(values[key]) : whole))

const toLetter = (sticker: string): string => SPEFFZ[sticker] ?? sticker

const stickers = ({ set }: LoadedSet, c: AlgCase): string => {
  if (set.id === 'ltct') return c.path.slice(1).join('-')
  if (set.id === 'twists3') return c.path[2].split('·').join('-')
  // Twists and flips are labelled by their pieces already ('' = nothing to add).
  return set.caseSecondary?.(c, toLetter) ?? ''
}

const groupHeading = (lang: Lang, setId: string, group: string): string => {
  const t = TEXT[lang]
  if (setId === 'ltct') {
    const [target, twist] = group.split('') as Array<'U' | 'D'>
    return fill(t.layers, { g: group, t: t.layerNames[target], w: t.layerNames[twist] })
  }
  return fill(t.group[setId === 't2c' ? 'corner' : 'buffer'], { g: group })
}

const caseTables = (lang: Lang, loaded: LoadedSet): string => {
  const t = TEXT[lang]
  const groups = new Map<string, AlgCase[]>()
  for (const c of loaded.cases) {
    const list = groups.get(c.path[0])
    if (list) list.push(c)
    else groups.set(c.path[0], [c])
  }
  const withStickers = loaded.cases.some((c) => stickers(loaded, c) !== '')
  const head = [loaded.set.usesLetterScheme ? t.columns.letters : t.columns.pieces, ...(withStickers ? [t.columns.pieces] : []), t.columns.alg]

  const jump = [...groups].map(([g, list]) => `<li><a href="#${g}">${esc(g)}</a> (${list.length})</li>`)
  const tables = [...groups].map(([g, list]) => {
    const rows = list.map((c) => {
      const cells = [loaded.set.caseLabel(c, toLetter), ...(withStickers ? [stickers(loaded, c)] : [])]
      return `<tr>${cells.map((x) => `<td>${esc(x)}</td>`).join('')}<td class="alg">${esc(c.algs[0] ?? '')}</td></tr>`
    })
    return `<h2 id="${g}">${esc(groupHeading(lang, loaded.set.id, g))}</h2>
<table>
<thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
</table>`
  })
  return `<ul class="jump">${jump.join('')}</ul>\n${tables.join('\n')}`
}

const alternates = (setId?: string): Array<[string, string]> => [
  ...LANGS.map((l): [string, string] => [l, SITE + pagePath(l, setId)]),
  ['x-default', SITE + pagePath('en', setId)],
]

const STYLE = `
:root{color-scheme:light dark;--bg:#f7f7fc;--fg:#20232f;--muted:#4a5163;--line:#e3e2ef;--accent:#564fd0;--on-accent:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#15151f;--fg:#e9e9f3;--muted:#bcbfd2;--line:#3b3b58;--accent:#b4b0fc;--on-accent:#14141f}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:1rem/1.6 system-ui,sans-serif}
header,main,footer{max-width:56rem;margin:0 auto;padding:1rem}
header,footer{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;align-items:center;justify-content:space-between}
footer{border-top:1px solid var(--line);margin-top:2rem;color:var(--muted);font-size:.9rem}
nav{display:flex;flex-wrap:wrap;gap:.25rem 1rem}
a{color:var(--accent)}
.home{display:flex;align-items:center;gap:.5rem;color:var(--fg);font-weight:600;text-decoration:none}
h1{font-size:1.9rem;line-height:1.25;margin:.5rem 0 1rem}
h2{font-size:1.3rem;margin:2rem 0 .25rem}
main>p{max-width:42rem}
.button{display:inline-block;padding:.55rem 1.1rem;border-radius:.4rem;background:var(--accent);color:var(--on-accent);text-decoration:none;font-weight:600}
.jump{display:flex;flex-wrap:wrap;gap:.25rem 1rem;padding:0;list-style:none}
.sets{padding-left:1.2rem}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;vertical-align:top;padding:.35rem .75rem .35rem 0;border-bottom:1px solid var(--line)}
th{color:var(--muted);font-weight:600}
.alg{overflow-wrap:anywhere}
`.trim()

const jsonLd = (data: unknown): string =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`

const layout = (lang: Lang, page: {
  setId?: string
  title: string
  description: string
  body: string
}): string => {
  const t = TEXT[lang]
  const url = SITE + pagePath(lang, page.setId)
  const crumbs = [
    { name: 'Algfolded', item: `${SITE}/` },
    { name: t.overview, item: SITE + pagePath(lang) },
    ...(page.setId ? [{ name: t.sets[page.setId].h1, item: url }] : []),
  ]
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}">
<link rel="canonical" href="${url}">
${alternates(page.setId).map(([l, href]) => `<link rel="alternate" hreflang="${l}" href="${href}">`).join('\n')}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Algfolded">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/favicons/favicon.svg">
<link rel="icon" type="image/png" href="/favicons/favicon-96x96.png" sizes="96x96">
${jsonLd({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
  })}
<style>${STYLE}</style>
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
<header>
<a class="home" href="/"><img src="/favicons/favicon.svg" alt="" width="28" height="28">Algfolded</a>
<nav aria-label="${esc(t.language)}">${LANGS.map((l) => l === lang
    ? `<span aria-current="true">${LANG_NAMES[l]}</span>`
    : `<a href="${pagePath(l, page.setId)}" lang="${l}" hreflang="${l}">${LANG_NAMES[l]}</a>`).join('')}</nav>
</header>
<main>
${page.body}
</main>
<footer>
<span>${esc(t.credits)} <a href="https://github.com/nbwzx/blddb">BLDDB</a></span>
<nav><a href="https://github.com/tobipch/algfolded">GitHub</a><a href="/#/imprint">${esc(t.imprint)}</a><a href="/#/privacy">${esc(t.privacy)}</a></nav>
</footer>
</body>
</html>
`
}

const paragraphs = (texts: string[], n = 0): string =>
  texts.map((p) => `<p>${esc(fill(p, { n }))}</p>`).join('\n')

const setLinks = (lang: Lang, sets: LoadedSet[]): string => {
  const t = TEXT[lang]
  return `<ul class="sets">${sets.map(({ set, cases }) =>
    `<li><a href="${pagePath(lang, set.id)}">${esc(t.sets[set.id].h1)}</a> (${fill(t.cases, { n: cases.length })})</li>`,
  ).join('')}</ul>`
}

const setPage = (lang: Lang, loaded: LoadedSet, all: LoadedSet[]): string => {
  const t = TEXT[lang]
  const { set, cases } = loaded
  const text = t.sets[set.id]
  const n = cases.length
  return layout(lang, {
    setId: set.id,
    title: text.title,
    description: fill(text.description, { n }),
    body: `<nav><a href="${pagePath(lang)}">${esc(t.overview)}</a></nav>
<h1>${esc(text.h1)}</h1>
${paragraphs(text.intro, n)}
<p><a class="button" href="${trainPath(set.id)}">${esc(t.train)}</a></p>
${paragraphs([...(set.usesLetterScheme ? [t.lettering] : []), ...(set.id === 'ltct' ? [] : [t.buffers]), ...(COMMUTATOR_SETS.includes(set.id) ? [t.commutators] : [])])}
${caseTables(lang, loaded)}
<h2>${esc(t.practiceH2)}</h2>
${paragraphs([t.practice])}
<p><a class="button" href="${trainPath(set.id)}">${esc(t.train)}</a></p>
<h2>${esc(t.otherSets)}</h2>
${setLinks(lang, all.filter((s) => s !== loaded))}`,
  })
}

const overviewPage = (lang: Lang, all: LoadedSet[]): string => {
  const t = TEXT[lang]
  return layout(lang, {
    title: t.overviewTitle,
    description: t.overviewDescription,
    body: `<h1>${esc(t.overviewH1)}</h1>
${paragraphs(t.overviewIntro)}
${setLinks(lang, all)}
<h2>${esc(t.practiceH2)}</h2>
${paragraphs([t.practice])}
<p><a class="button" href="/">${esc(t.openApp)}</a></p>`,
  })
}

const sitemap = (setIds: Array<string | undefined>): string => {
  const urls = setIds.flatMap((id) => LANGS.map((lang) => `<url>
<loc>${SITE}${pagePath(lang, id)}</loc>
${alternates(id).map(([l, href]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${href}"/>`).join('\n')}
</url>`))
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
<url><loc>${SITE}/</loc></url>
${urls.join('\n')}
</urlset>
`
}

const fileOf = (path: string): string => `${path.slice(1)}index.html`

export const buildPages = async (algsets: Algset[]): Promise<OutputFile[]> => {
  const all: LoadedSet[] = await Promise.all(algsets.map(async (set) => ({
    set,
    cases: set.derive(await set.load(), {
      bufferOrder: DEFAULT_CORNER_BUFFER_ORDER,
      edgeBufferOrder: DEFAULT_EDGE_BUFFER_ORDER,
    }),
  })))
  return [
    ...LANGS.flatMap((lang) => [
      { fileName: fileOf(pagePath(lang)), source: overviewPage(lang, all) },
      ...all.map((s) => ({ fileName: fileOf(pagePath(lang, s.set.id)), source: setPage(lang, s, all) })),
    ]),
    { fileName: 'sitemap.xml', source: sitemap([undefined, ...algsets.map((s) => s.id)]) },
    { fileName: 'robots.txt', source: `User-agent: *\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n` },
  ]
}
