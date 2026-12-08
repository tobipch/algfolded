import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest'
import {setActivePinia, createPinia} from 'pinia'
import {useAlgsetStore} from '@/stores/AlgsetStore'
import {useMistakeStore} from '@/stores/MistakeStore'
import {useBluetoothCubeStore} from '@/stores/BluetoothCubeStore'
import {useSettingsStore} from '@/stores/SettingsStore'
import {useSessionStore} from '@/stores/SessionStore'
// @ts-ignore -- plain JS helper
import {algToFaceMoves} from '@/helpers/alg_match'

// The wiring around the pure diagnosis: the cube store names the mistake when
// its far check fires, and booking the case puts it into the stats entry and
// the confusion tally.

beforeEach(async () => {
    localStorage.clear()
    setActivePinia(createPinia())
    await useAlgsetStore().activate('commCorner')
})
afterEach(() => { vi.useRealTimers() })

// Arm `caseId` in letter-pair mode with the keyboard simulator, execute
// `moves`, and let the far check run.
const executeOn = async (caseId: string, moves: string[]) => {
    const algset = useAlgsetStore()
    useSettingsStore().store.letterPairMode = true
    const bt = useBluetoothCubeStore()
    const {connectKeyboard, onMove} = bt._getInternals()
    connectKeyboard()
    await bt.startTracking(algset.byId[caseId].scrambles[0], null, caseId)
    vi.useFakeTimers()
    for (const m of moves) onMove(m)
    vi.advanceTimersByTime(2500)
    return bt
}
const movesOf = (caseId: string): string[] => algToFaceMoves(useAlgsetStore().byId[caseId].algs[0]) ?? []

describe('MistakeStore', () => {
    it('finds the inverse case through the set', () => {
        expect(useMistakeStore().inverseIdOf('ADM')).toBe('AMD')
    })

    it('the cube store diagnoses the inverse when the far check fires', async () => {
        const bt = await executeOn('ADM', movesOf('AMD'))
        expect(bt.tooFarFromSolved).toBe(true)
        expect(bt.diagnosis).toEqual({type: 'inverse'})
        // the next move clears it
        bt._getInternals().onMove('U')
        expect(bt.diagnosis).toBeNull()
    })

    it('another letter is booked into the stats entry and the tally', async () => {
        // ADO goes to another piece than ADM (ADN would only twist corners,
        // which stays under the far check's threshold)
        const bt = await executeOn('ADM', movesOf('ADO'))
        expect(bt.diagnosis?.type).toBe('other_case')
        const session = useSessionStore()
        session.recordSolve({key: 'ADM', ms: 1000})
        const entry = session.store.stats[session.store.stats.length - 1] as unknown as Record<string, unknown>
        expect(entry.mistake).toBe('other_case')
        expect(entry.confusedWith).toBe('ADO')
        expect(useMistakeStore().topFive).toEqual([{caseId: 'ADM', confusedWith: 'ADO', count: 1}])
        expect(JSON.parse(localStorage.getItem('algfolded_confusions:commCorner')!)).toEqual({ADM: {ADO: 1}})
        // booked once only
        session.recordSolve({key: 'ADM', ms: 1000})
        const next = session.store.stats[session.store.stats.length - 1] as unknown as Record<string, unknown>
        expect(next.mistake).toBeUndefined()
    })

    it('a mistake made on another case is not booked on this one', async () => {
        await executeOn('ADM', movesOf('ADO'))
        const session = useSessionStore()
        session.recordSolve({key: 'ADN', ms: 1000})
        const entry = session.store.stats[session.store.stats.length - 1] as unknown as Record<string, unknown>
        expect(entry.mistake).toBeUndefined()
        expect(useMistakeStore().topFive).toEqual([])
    })
})
