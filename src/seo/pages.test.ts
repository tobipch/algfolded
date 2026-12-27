// @vitest-environment node
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { ALGSETS } from '@/algsets/registry'
import { buildPages, type OutputFile } from './pages'
import { LANGS, SITE, SLUGS, pagePath, readTrainLink, trainPath } from './paths'
import { TEXT } from './content'

let files: OutputFile[]
const file = (name: string) => files.find((f) => f.fileName === name)!.source
const html = () => files.filter((f) => f.fileName.endsWith('.html'))
const count = (s: string, part: string) => s.split(part).length - 1

beforeAll(async () => {
  files = await buildPages(ALGSETS)
})

describe('static algorithm pages', () => {
  it('has an address and a text in every language for every algset', () => {
    for (const { id } of ALGSETS) {
      expect(SLUGS[id], id).toBeTruthy()
      for (const lang of LANGS) expect(TEXT[lang].sets[id], `${lang} ${id}`).toBeTruthy()
    }
    expect(html()).toHaveLength(LANGS.length * (ALGSETS.length + 1))
  })

  it('lists every case of a set with an algorithm', () => {
    const page = file('algs/corner-commutators/index.html')
    expect(count(page, '<td class="alg">')).toBe(1008)
    expect(page).toContain('All 1008 corner commutators')
    for (const f of html()) expect(f.source, f.fileName).not.toContain('<td class="alg"></td>')
  })

  it('leaves no placeholder unfilled', () => {
    for (const f of html()) {
      const text = f.source.replace(/<style>.*?<\/style>/s, '').replace(/<script.*?<\/script>/gs, '')
      expect(text, f.fileName).not.toMatch(/\{\w+\}|undefined/)
    }
  })

  it('gives every page its own title and description of a length results show', () => {
    const titles = html().map((f) => /<title>(.*?)<\/title>/.exec(f.source)![1])
    const descriptions = html().map((f) => /name="description" content="(.*?)"/.exec(f.source)![1])
    expect(new Set(titles).size).toBe(titles.length)
    expect(new Set(descriptions).size).toBe(descriptions.length)
    for (const t of titles) expect(t.length, t).toBeLessThanOrEqual(60)
    for (const d of descriptions) expect(d.length, d).toBeLessThanOrEqual(185)
  })

  it('links only to pages that exist, also from index.html', () => {
    const known = new Set(html().map((f) => '/' + f.fileName.replace('index.html', '')))
    const pages = [...html().map((f) => f.source), readFileSync('index.html', 'utf8')]
    for (const source of pages) {
      const links = [...source.matchAll(/href="(?:https:\/\/algfolded\.tobip\.ch)?(\/[^"]*algs\/[^"]*)"/g)]
      expect(links.length).toBeGreaterThan(0)
      for (const [, path] of links) expect(known.has(path), path).toBe(true)
    }
  })

  it('names itself as canonical and lists every page in the sitemap', () => {
    const map = file('sitemap.xml')
    for (const lang of LANGS) {
      for (const id of [undefined, ...ALGSETS.map((s) => s.id)]) {
        const path = pagePath(lang, id)
        expect(file(`${path.slice(1)}index.html`)).toContain(`rel="canonical" href="${SITE}${path}"`)
        expect(map).toContain(`<loc>${SITE}${path}</loc>`)
      }
    }
    expect(file('robots.txt')).toContain(`${SITE}/sitemap.xml`)
  })
})

describe('links into the trainer', () => {
  it('opens the set a page links to', () => {
    for (const { id } of ALGSETS) {
      expect(readTrainLink(SITE + trainPath(id))).toEqual({ algsetId: id, cleaned: '/' })
    }
  })

  it('keeps the rest of the address', () => {
    expect(readTrainLink(`${SITE}/?algset=ltct&cubelog=1#/select`))
      .toEqual({ algsetId: 'ltct', cleaned: '/?cubelog=1#/select' })
  })

  it('ignores an unknown set', () => {
    expect(readTrainLink(`${SITE}/?algset=toString`)).toBeNull()
    expect(readTrainLink(`${SITE}/`)).toBeNull()
  })
})
