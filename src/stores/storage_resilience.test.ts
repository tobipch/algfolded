import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// Corrupt localStorage used to take the whole app down: several stores called
// `JSON.parse(localStorage.getItem(…))` directly, some of it at *module* scope,
// so one bad value threw during module evaluation and the user got a blank page
// with no way to recover without devtools. These tests pin that down — every
// store must come up on garbage, on a hostile storage, and on a full quota.
//
// Modules are imported fresh per test (resetModules) because the module-scope
// migrations only run once per module instance.

const CORRUPT = ['{not json', '', '[1,2', 'undefined', '{"a":]'] as const

const freshPinia = () => setActivePinia(createPinia())

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  freshPinia()
})

describe('stores survive corrupt localStorage', () => {
  it('SettingsStore falls back to defaults', async () => {
    for (const bad of CORRUPT) {
      vi.resetModules(); localStorage.clear(); freshPinia()
      localStorage.setItem('ltctTrainerSettings', bad)
      const { useSettingsStore } = await import('@/stores/SettingsStore')
      const s = useSettingsStore()
      expect(s.store.bufferOrder).toEqual(['UFR', 'UFL', 'UBR', 'UBL', 'RDF', 'FDL'])
      expect(s.store.smartSelection).toBe(true)
    }
  })

  it('SettingsStore keeps readable settings and fills in new keys', async () => {
    localStorage.setItem('ltctTrainerSettings', JSON.stringify({ smartSelection: false }))
    const { useSettingsStore } = await import('@/stores/SettingsStore')
    const s = useSettingsStore()
    expect(s.store.smartSelection).toBe(false)
    expect(s.store.bufferOrder).toBeDefined() // default merged in
  })

  it('SettingsStore turns a flow length in pages into the same number of cases', async () => {
    // Flow runs used to be set in pages of five; four pages are twenty cases.
    localStorage.setItem('ltctTrainerSettings', JSON.stringify({ flowPages: 4, smartSelection: false }))
    const { useSettingsStore } = await import('@/stores/SettingsStore')
    const s = useSettingsStore()
    expect(s.store.flowCases).toBe(20)
    expect('flowPages' in s.store).toBe(false)
    expect(s.store.smartSelection).toBe(false)
  })

  it('SettingsStore ignores a nonsense flow length in pages', async () => {
    for (const pages of ['x', null, -2, 0]) {
      vi.resetModules(); localStorage.clear(); freshPinia()
      localStorage.setItem('ltctTrainerSettings', JSON.stringify({ flowPages: pages }))
      const { useSettingsStore } = await import('@/stores/SettingsStore')
      const s = useSettingsStore()
      expect(s.store.flowCases).toBe(20) // the default
      expect('flowPages' in s.store).toBe(false)
    }
  })

  it('SettingsStore defaults flow without a cube to blocks, and repairs a nonsense value', async () => {
    for (const [stored, expected] of [[undefined, 'block'], ['case', 'case'], ['pages', 'block'], [7, 'block']] as const) {
      vi.resetModules(); localStorage.clear(); freshPinia()
      localStorage.setItem('ltctTrainerSettings', JSON.stringify({ flowManualStep: stored }))
      const { useSettingsStore } = await import('@/stores/SettingsStore')
      expect(useSettingsStore().store.flowManualStep).toBe(expected)
    }
  })

  it('BluetoothCubeStore keeps the cube log off on a corrupt switch', async () => {
    localStorage.setItem('algfolded_cubelog', '{kaputt')
    const { useBluetoothCubeStore } = await import('@/stores/BluetoothCubeStore')
    expect(useBluetoothCubeStore().cubeLogOn).toBe(false)
  })

  it('BluetoothCubeStore survives corrupt remembered cubes', async () => {
    localStorage.setItem('algfolded_bt_show_all', '"ja"')
    localStorage.setItem('algfolded_last_cube', '{kaputt')
    localStorage.setItem('algfolded_cube_macs', '[1,2')
    const { useBluetoothCubeStore } = await import('@/stores/BluetoothCubeStore')
    const bt = useBluetoothCubeStore()
    expect(typeof bt.showAllDevices).toBe('boolean')
    await bt.refreshLastCube()
    expect(bt.lastCube).toBe(null)
  })

  it('LetterSchemeStore falls back to the default scheme', async () => {
    localStorage.setItem('ltctLetterScheme', '{kaputt')
    localStorage.setItem('ltctEdgeLetterScheme', 'auch kaputt')
    const { useLetterSchemeStore } = await import('@/stores/LetterSchemeStore')
    const ls = useLetterSchemeStore()
    expect(ls.toLetter('UBL')).toBe('A')
    expect(ls.toLetter('UB')).toBe('A')
  })

  it('SessionStore module evaluates with a corrupt legacy stats key', async () => {
    localStorage.setItem('ltct_stats_array', '{abgeschnitten')
    localStorage.setItem('ltct_store', 'ebenfalls kaputt')
    localStorage.setItem('ltct_srs', '[[[')
    await expect(import('@/stores/SessionStore')).resolves.toBeDefined()
  })

  it('SessionStore comes up with an empty run on corrupt data', async () => {
    localStorage.setItem('ltct_store:commCorner', '{kaputt')
    const { useSessionStore } = await import('@/stores/SessionStore')
    const s = useSessionStore()
    expect(s.store.stats).toEqual([])
    expect(s.store.keys).toEqual([])
  })

  it('SessionStore reads a pre-flow run as the mode it was left in', async () => {
    // Modes used to be a boolean. A run stored before flow existed must come
    // back as 'recap', not silently drop the user's half-finished recap.
    localStorage.setItem('ltct_store:commCorner', JSON.stringify({
      keys: ['k1'], recapMode: true, keysCount: {k1: 0}, currentKey: null,
      currentScramble: null, upcoming: [], stats: [],
    }))
    const { useSessionStore } = await import('@/stores/SessionStore')
    const s = useSessionStore()
    expect(s.store.mode).toBe('recap')
    expect('recapMode' in s.store).toBe(false)
  })

  it('SessionStore reads a pre-flow run without recap as practice', async () => {
    localStorage.setItem('ltct_store:commCorner', JSON.stringify({
      keys: [], recapMode: false, keysCount: {}, currentKey: null,
      currentScramble: null, upcoming: [], stats: [],
    }))
    const { useSessionStore } = await import('@/stores/SessionStore')
    expect(useSessionStore().store.mode).toBe('practice')
  })

  it('SessionStore reads a run stored before "recap again" existed', async () => {
    // No recapDone in the persisted shape must not surface the navbar offer.
    localStorage.setItem('ltct_store:commCorner', JSON.stringify({
      keys: ['k1'], mode: 'practice', keysCount: {k1: 1}, currentKey: null,
      currentScramble: null, upcoming: [], stats: [],
    }))
    const { useSessionStore } = await import('@/stores/SessionStore')
    expect(useSessionStore().store.recapDone).toBe(false)
  })

  it('SessionStore loads stats entries stored before the recall/execution split', async () => {
    // Entries from before smart-cube timing carry no recallMs / execMs / moves
    // / tps / maxPauseMs. They must load as they are, next to new ones.
    const old = {i: 0, key: 'k1', scramble: "R U R'", ms: 1234, clientId: 'c-old'}
    const timed = {i: 1, key: 'k1', scramble: "R U R'", ms: 900, clientId: 'c-new',
      recallMs: 400, execMs: 900, moves: 8, tps: 8.89, maxPauseMs: 120, maxPauseAfterMove: 3}
    localStorage.setItem('ltct_store:commCorner', JSON.stringify({
      keys: ['k1'], mode: 'practice', keysCount: {k1: 2}, currentKey: null,
      currentScramble: null, upcoming: [], stats: [old, timed],
    }))
    const { useSessionStore } = await import('@/stores/SessionStore')
    const s = useSessionStore()
    expect(s.store.stats).toEqual([old, timed])
    expect((s.store.stats[0] as Record<string, unknown>).recallMs).toBeUndefined()
  })

  it('SessionStore keeps a stored mode and repairs a nonsense one', async () => {
    for (const [stored, expected] of [['flow', 'flow'], ['nonsense', 'practice'], [7, 'practice']] as const) {
      vi.resetModules(); localStorage.clear(); freshPinia()
      localStorage.setItem('ltct_store:commCorner', JSON.stringify({
        keys: [], mode: stored, keysCount: {}, currentKey: null,
        currentScramble: null, upcoming: [], stats: [],
      }))
      const { useSessionStore } = await import('@/stores/SessionStore')
      expect(useSessionStore().store.mode).toBe(expected)
    }
  })

  it('SessionStore keeps a stats entry stored before mistakes were booked', async () => {
    // Entries from before the diagnosis carry no mistake / confusedWith.
    localStorage.setItem('ltct_store:commCorner', JSON.stringify({
      keys: ['ADM'], mode: 'practice', keysCount: {ADM: 1}, currentKey: null,
      currentScramble: null, upcoming: [],
      stats: [{i: 0, key: 'ADM', scramble: 'R U', ms: 1234, clientId: 'x'}],
    }))
    const { useSessionStore } = await import('@/stores/SessionStore')
    const stats = useSessionStore().store.stats as unknown as Record<string, unknown>[]
    expect(stats).toHaveLength(1)
    expect(stats[0].ms).toBe(1234)
    expect(stats[0].mistake).toBeUndefined()
  })

  it('MistakeStore comes up with an empty confusion tally on corrupt data', async () => {
    for (const bad of [...CORRUPT, '[1,2]', '{"ADM":{"ADN":"x"}}']) {
      vi.resetModules(); localStorage.clear(); freshPinia()
      localStorage.setItem('algfolded_confusions:commCorner', bad)
      const { useMistakeStore } = await import('@/stores/MistakeStore')
      const m = useMistakeStore()
      expect(m.confusions).toEqual({})
      expect(m.topFive).toEqual([])
    }
  })

  it('MistakeStore reads a stored confusion tally', async () => {
    localStorage.setItem('algfolded_confusions:commCorner', JSON.stringify({ADM: {ADN: 2}}))
    const { useMistakeStore } = await import('@/stores/MistakeStore')
    expect(useMistakeStore().topFive).toEqual([{caseId: 'ADM', confusedWith: 'ADN', count: 2}])
  })

  it('FlowStore keeps bucket entries stored before they carried a mistake type', async () => {
    localStorage.setItem('algfolded_flow_trouble:commCorner', JSON.stringify({ADM: {strikes: 3, lastAt: 1}}))
    const { useFlowStore } = await import('@/stores/FlowStore')
    expect(useFlowStore().bucket).toEqual(['ADM'])
  })

  it('SelectedStore comes up with an empty selection', async () => {
    localStorage.setItem('currentLtctArray:commCorner', 'nope')
    const { useSelectedStore } = await import('@/stores/SelectedStore')
    expect(useSelectedStore().store.keys).toEqual([])
  })

  it('PresetStore comes up with just the starred preset', async () => {
    localStorage.setItem('ltct_presets_arrays:commCorner', '}{')
    const { usePresetsStore, starredName } = await import('@/stores/PresetStore')
    expect(Object.keys(usePresetsStore().map)).toEqual([starredName])
  })

  it('CustomAlgsStore and PreferredAlgStore come up empty', async () => {
    localStorage.setItem('algfoldedCustomAlgs:commCorner', 'x')
    localStorage.setItem('algfoldedPreferredAlgs:commCorner', 'y')
    const { useCustomAlgsStore } = await import('@/stores/CustomAlgsStore')
    const { usePreferredAlgStore } = await import('@/stores/PreferredAlgStore')
    expect(useCustomAlgsStore().store).toEqual({})
    expect(usePreferredAlgStore().store).toEqual({})
  })

  it('SolveSyncStore comes up with an empty queue', async () => {
    localStorage.setItem('algfolded_solve_queue', '{"nicht":"ein array"}')
    const { useSolveSyncStore } = await import('@/stores/SolveSyncStore')
    expect(useSolveSyncStore().queue).toEqual([])
  })
})

describe('stores survive a storage that refuses to cooperate', () => {
  it('reading throws (blocked storage) -> stores still start', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const { useSettingsStore } = await import('@/stores/SettingsStore')
    const { useSelectedStore } = await import('@/stores/SelectedStore')
    expect(useSettingsStore().store.smartSelection).toBe(true)
    expect(useSelectedStore().store.keys).toEqual([])
  })

  it('writing throws (quota full) -> the app keeps working, just unsaved', async () => {
    const { nextTick } = await import('vue')
    const { useSettingsStore } = await import('@/stores/SettingsStore')
    const { useSelectedStore } = await import('@/stores/SelectedStore')
    const settings = useSettingsStore()
    const selected = useSelectedStore()

    const errors: unknown[] = []
    const onError = (e: ErrorEvent) => errors.push(e.error)
    window.addEventListener('error', onError)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError')
    })

    settings.store.smartSelection = false
    selected.store.keys = ['UFR UBL LUF']
    await nextTick()
    await nextTick()

    // the change is live in memory even though it could not be persisted
    expect(settings.store.smartSelection).toBe(false)
    expect(selected.store.keys).toEqual(['UFR UBL LUF'])
    expect(errors).toEqual([])
    window.removeEventListener('error', onError)
  })
})
