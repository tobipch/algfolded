import { beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
// @ts-expect-error -- jsdom ships no types (no @types/jsdom); only .window is used
import { JSDOM } from 'jsdom'

// This file runs for every suite, including the pure-logic ones that opt into
// the node environment (`@vitest-environment node`), so everything here has to
// tolerate a missing DOM.
const hasDom = typeof window !== 'undefined'

// Node 25+ brings a localStorage, sessionStorage and Storage of its own; the
// storages are undefined unless Node runs with --localstorage-file. vitest's
// jsdom environment does not replace globals Node already has, so the tests
// would see Node's empty ones instead of jsdom's. Where that happened, take
// all three from a jsdom window (same origin), so Storage.prototype spies
// still reach the storage the code under test uses. On Node 22 and 24 this
// does nothing.
if (hasDom && typeof document !== 'undefined' && globalThis.localStorage === undefined) {
  const win = new JSDOM('', { url: location.href }).window
  for (const key of ['localStorage', 'sessionStorage', 'Storage'] as const) {
    Object.defineProperty(globalThis, key, { value: win[key], configurable: true, writable: true })
  }
}

// A fresh Pinia and a clean localStorage for every test. Stores read
// localStorage at creation time, so leaking state between tests would make
// them order-dependent — the failure mode that makes store suites untrustworthy.
beforeEach(() => {
  if (typeof localStorage !== 'undefined') localStorage.clear()
  setActivePinia(createPinia())
})

// jsdom has no matchMedia; some Bootstrap/theme code paths probe it.
if (hasDom && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia
}
