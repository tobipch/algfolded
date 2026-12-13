import {defineStore} from 'pinia'
import {computed, reactive, ref, watch} from "vue";
import {random_element} from "@/helpers/helpers";
import {makeScramble, displayAlg} from "@/helpers/scramble_utils"
import {detectAlg, normalizeMoves} from "@/helpers/alg_match"
import {updateEma, caseWeight, weightedRandomPick, median, MIN_SOLVES_WEIGHTED} from "@/helpers/srs"
import {computeSolveTiming, splitSolveTiming} from "@/helpers/solve_timing"
import {useSettingsStore} from "@/stores/SettingsStore"
import {useAlgsetStore} from "@/stores/AlgsetStore"
import {useSolveSyncStore} from "@/stores/SolveSyncStore"
import {useBluetoothCubeStore} from "@/stores/BluetoothCubeStore"
import {usePreferredAlgStore} from "@/stores/PreferredAlgStore"
import {useCustomAlgsStore} from "@/stores/CustomAlgsStore"
import {useDisplayStore} from "@/stores/DisplayStore"
import {useMistakeStore} from "@/stores/MistakeStore"
import {i18n} from "@/locale"
import {splitCombined} from "@/helpers/cancellation"
import {LEGACY_ALGSET_ID} from "@/algsets/registry"
import {readNamespaced, writeNamespaced, migrateToNamespaced, readJson, writeJson, readString,
    isFlatSession, isFlatSrs, isFlatNumber} from "@/helpers/namespaced_storage"

const statsKey = 'ltct_stats_array';
const storeKey = 'ltct_store';
const srsKey = 'ltct_srs';
const srsCounterKey = 'ltct_srs_counter';

// A fresh, empty run.
const makeDefaultStore = () => ({
    // array of keys selected
    "keys": [],

    // 'practice' | 'recap' | 'flow' — how the next "start" runs
    "mode": "practice",

    // true once a recap ran out of cases: every selected case has been seen,
    // so the trainer offers to recap the same selection again. Stays set until
    // a new recap starts or the user goes back to the selection screen.
    "recapDone": false,

    // map key => count
    "keysCount": {},

    // currently (to be solved) object from allCases: {key: string, scramble: string, count: num}
    "currentKey": null,

    "currentScramble": null,

    // lookahead queue of upcoming cases [{key, scramble}], shown as a preview
    "upcoming": [],

    // array of objects: {i=index, key, scramble, ms}
    "stats": [],
})

// Legacy: stats once lived in their own key; fold them into the flat store
// once, before it gets namespaced below.
const legacyStats = readJson(statsKey, null)
if (Array.isArray(legacyStats) && readString(storeKey) === null) {
    writeJson(storeKey, {...makeDefaultStore(), stats: legacyStats})
}

// Per-algset namespacing: lift any pre-multi-algset flat data into the
// default set's slot, so each set keeps its own run / SRS history.
migrateToNamespaced(storeKey, LEGACY_ALGSET_ID, isFlatSession)
migrateToNamespaced(srsKey, LEGACY_ALGSET_ID, isFlatSrs)
migrateToNamespaced(srsCounterKey, LEGACY_ALGSET_ID, isFlatNumber)

export const MODES = ['practice', 'recap', 'flow']

// Read a set's run slot, defaulting to an empty run and guarding old shapes.
const loadStore = (id) => {
    const s = readNamespaced(storeKey, id, makeDefaultStore())
    if (!Array.isArray(s.upcoming)) s.upcoming = [] // pre-lookahead persisted runs
    if (!Array.isArray(s.stats)) s.stats = []
    // Modes used to be a single boolean. A run stored before flow existed
    // carries `recapMode` instead of `mode`, and must come back as the mode it
    // was left in.
    if (!MODES.includes(s.mode)) s.mode = s.recapMode === true ? 'recap' : 'practice'
    delete s.recapMode
    if (typeof s.recapDone !== 'boolean') s.recapDone = false // pre-recap-again runs
    return s
}

// Stable per-solve id so a solve can be deduplicated / deleted on the server.
const makeClientId = () =>
    (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)

export const TimerState = Object.freeze({
    NOT_RUNNING: 0,
    AWAITING_READY: 1, // user just started to hold space but there is the gap still
    READY: 2, // space button held down to start
    RUNNING: 3,
    STOPPING: 4, // space button held down after timer stopped
});

// store for current case/scramble and stats
export const useSessionStore = defineStore('session', () => {
    const algset = useAlgsetStore()
    const store = reactive(loadStore(algset.activeId))
    const srsData = reactive(readNamespaced(srsKey, algset.activeId, {}))
    const srsCounter = ref(readNamespaced(srsCounterKey, algset.activeId, 0))
    const recentCases = ref([])
    const sessionStartedAt = ref(0)

    const timerState = ref(TimerState.NOT_RUNNING)

    const observingResult = ref(0)

    const stats = () => store.stats

    const resetKeysCount = () => {
        store.keysCount = {}
        store.keys.forEach(k => store.keysCount[k] = 0)
    }

    const deleteResult = i => {
        // "undo" the result, recovering its recap in case of misscramble
        const key = store.stats[i].key
        if (store.keysCount[key] > 0) {
            store.keysCount[key]--
        }
        // also drop the solve from the account database / pending sync queue
        if (store.stats[i].clientId) {
            useSolveSyncStore().remove(store.stats[i].clientId)
        }
        store.stats.splice(i, 1)
        // rebuild indexes
        for (let j = Math.max(i - 1, 0); j < store.stats.length; j++) {
            store.stats[j].i = j
        }
        observingResult.value = Math.max(0, stats().length - 1)
    }

    // Date object when timer was started
    const timerStarted = ref(0)

    const casesWithZeroCount = computed(() => {
        return Object.keys(store.keysCount).filter(key => store.keysCount[key] === 0)
    });

    // How many cases to preview ahead of the current one (next + next-next).
    const LOOKAHEAD = 2

    // Keys we must not pick again right now: the current case and anything
    // already queued — so the preview never shows duplicates back-to-back.
    const reservedKeys = () => {
        const r = new Set()
        if (store.currentKey) r.add(store.currentKey)
        for (const u of store.upcoming) r.add(u.key)
        return r
    }

    // Pick a single key honoring recap mode, cooldown and the `avoid` set.
    // Returns null only when no admissible key exists (recap exhausted).
    // `uniform`: every admissible case equally likely, no weighting.
    /** @param {Set<string>} [avoid] @param {{uniform?: boolean}} [options] */
    const chooseKey = (avoid = new Set(), {uniform = false} = {}) => {
        if (store.keys.length === 0) return null
        if (store.mode === 'recap') {
            const zero = casesWithZeroCount.value
            const pool = zero.filter(k => !avoid.has(k))
            return pool.length > 0 ? random_element(pool) : null
        }
        const cooldown = Math.min(3, Math.floor(store.keys.length / 2))
        const recentSet = new Set(recentCases.value.slice(-cooldown))
        let candidates = store.keys.filter(k => !recentSet.has(k) && !avoid.has(k))
        if (candidates.length === 0) candidates = store.keys.filter(k => !avoid.has(k))
        if (candidates.length === 0) candidates = store.keys
        if (uniform) return random_element(candidates)

        const settingsStore = useSettingsStore()
        if (settingsStore.store.smartSelection) {
            // the median over the cases that are weighted by their times
            const emas = candidates
                .filter(k => (srsData[k]?.n ?? 0) >= MIN_SOLVES_WEIGHTED)
                .map(k => srsData[k]?.a)
                .filter(a => a != null)
            const med = median(emas)
            const entries = candidates.map(key => ({
                key,
                weight: caseWeight(
                    srsData[key] || { a: null, n: 0, s: 0 },
                    med, srsCounter.value, store.keys.length,
                    settingsStore.store
                )
            }))
            return weightedRandomPick(entries)
        }
        if (Math.random() < 0.2) {
            const minCount = Math.min(...Object.values(store.keysCount))
            const least = Object.keys(store.keysCount).filter(key => store.keysCount[key] === minCount && !recentSet.has(key) && !avoid.has(key))
            const fallback = Object.keys(store.keysCount).filter(key => store.keysCount[key] === minCount && !avoid.has(key))
            return random_element(least.length > 0 ? least : (fallback.length > 0 ? fallback : candidates))
        }
        return random_element(candidates)
    }

    // Choose a key, record it for cooldown, and bundle it with a fresh scramble.
    /** @param {Set<string>} [avoid] @param {{uniform?: boolean}} [options] */
    const commitCase = (avoid, options) => {
        const key = chooseKey(avoid, options)
        if (key == null) return null
        recentCases.value.push(key)
        if (recentCases.value.length > 3) recentCases.value.shift()
        return { key, scramble: makeScramble(algset.byId[key]) }
    }

    // Top the lookahead queue back up to LOOKAHEAD entries (best-effort: in recap
    // mode near the end there may not be enough distinct cases left).
    const refillUpcoming = () => {
        while (store.upcoming.length < LOOKAHEAD) {
            const next = commitCase(reservedKeys())
            if (!next) break
            store.upcoming.push(next)
        }
    }

    // Advance to the next case: pull from the lookahead queue (or pick fresh) and
    // refill the queue behind it.
    const setRandomCase = () => {
        if (store.keys.length === 0) {
            store.currentKey = null
            store.currentScramble = null
            store.upcoming = []
            return
        }
        // Recap finished: drop the queue chosen under recap constraints.
        if (store.mode === 'recap' && casesWithZeroCount.value.length === 0) {
            store.mode = 'practice'
            store.recapDone = true
            store.upcoming = []
        }
        let next = store.upcoming.shift()
        if (!next) {
            next = commitCase(reservedKeys())
            if (!next) { // recap exhausted with an empty queue
                if (store.mode === 'recap') store.recapDone = true
                store.mode = 'practice'
                next = commitCase(reservedKeys())
            }
        }
        if (!next) return
        store.currentKey = next.key
        store.currentScramble = next.scramble
        refillUpcoming()
    }

    const setSelectedKeys = (keys) => {
        timerState.value = TimerState.NOT_RUNNING
        // Only reset recap/counts when the selection actually changed. This
        // preserves recap progress across page reloads, since App.vue calls
        // this on every boot.
        const sameKeys = keys.length === store.keys.length
            && keys.every(k => store.keys.includes(k))
        if (sameKeys) {
            // Drop queue entries produced before the algset data had loaded
            // (they carry empty scrambles) and regenerate the current one.
            store.upcoming = store.upcoming.filter(u => u.scramble)
            if (!store.currentScramble && store.currentKey && algset.byId[store.currentKey]) {
                store.currentScramble = makeScramble(algset.byId[store.currentKey])
            }
            if (!store.currentScramble) setRandomCase()
            else refillUpcoming() // ensure the preview queue is populated after a reload
            return
        }
        // The mode is the user's choice and stays: a recap over a new selection
        // starts fresh, because the counts are reset below.
        store.recapDone = false // a different selection is a different recap
        store.keys = keys
        recentCases.value = []
        store.upcoming = []
        resetKeysCount()
        setRandomCase()
    }

    const clearSession = () => {
        store.stats = [];
        observingResult.value = 0
        sessionStartedAt.value = 0
        untimedCount.value = 0
        lastPracticed.value = null
    }

    // Switching algset: persist the run/SRS we're leaving and load the one we're
    // entering, so each set keeps its own session and spaced-repetition history.
    watch(() => algset.activeId, (newId, oldId) => {
        if (oldId) {
            writeNamespaced(storeKey, oldId, store)
            writeNamespaced(srsKey, oldId, srsData)
            writeNamespaced(srsCounterKey, oldId, srsCounter.value)
        }
        const fresh = loadStore(newId)
        for (const k of Object.keys(store)) delete store[k]
        Object.assign(store, fresh)
        for (const k of Object.keys(srsData)) delete srsData[k]
        Object.assign(srsData, readNamespaced(srsKey, newId, {}))
        srsCounter.value = readNamespaced(srsCounterKey, newId, 0)
        recentCases.value = []
        for (const k of Object.keys(didntKnowMap)) delete didntKnowMap[k]
        observingResult.value = Math.max(0, store.stats.length - 1)
        timerState.value = TimerState.NOT_RUNNING
        untimedCount.value = 0
        lastPracticed.value = null
    })

    // when the competitor places his hands on the timer (aka holds spacebar)
    const getTimerReady = (timerStartDelayMs) => {
        if (timerState.value !== TimerState.NOT_RUNNING) {
            return // do nothing if timer is already running / waiting
        }
        if (timerStartDelayMs > 0) {
            timerState.value = TimerState.AWAITING_READY
            setTimeout(() => {
                if (timerState.value === TimerState.AWAITING_READY) {
                    timerState.value = TimerState.READY
                }
            }, timerStartDelayMs)
        } else {
            timerState.value = TimerState.READY
        }
    }

    const startTimer = () => {
        timerStarted.value = Date.now();
        timerState.value = TimerState.RUNNING;
    }

    // Smart cube: which algorithm the cube actually saw for this attempt
    // (null when solved by keyboard/touch or when nothing matched). Also keeps
    // the user's preferred alg up to date and records unlisted solutions as
    // custom algs — for timed and untimed practice alike.
    const detectExecutedAlg = (key) => {
        const bt = useBluetoothCubeStore()
        const solveMoves = bt.connected ? bt.consumeSolveMoves() : null
        if (!solveMoves || solveMoves.length === 0) return null
        const customAlgs = useCustomAlgsStore()
        const prefs = usePreferredAlgStore()
        const show = (a) => displayAlg(a, useSettingsStore().store.algNotation)
        // Pass the chosen alg so an equivalent alg (same moves, other
        // notation) earlier in the list doesn't override it. Resolve it
        // against the (deduplicated) list first, so a preference stored in a
        // spelling the list no longer carries converges to the listed one.
        const merged = customAlgs.mergedAlgs(key)
        let algUsed = detectAlg(solveMoves, merged, prefs.resolvePreferred(key, merged))
        if (algUsed) {
            if (prefs.recordDetected(key, algUsed)) {
                useDisplayStore().showToast(
                    i18n.global.t('timer.alg_detected_toast', {alg: show(algUsed)}), 'success')
            }
        } else {
            // Unlisted solution: record it as the user's own alg for
            // this case. Skip long sequences — those are fumbled
            // solves with corrections, not an algorithm.
            const norm = normalizeMoves(solveMoves)
            if (norm.length > 0 && norm.length <= 30) {
                const added = customAlgs.addAlg(key, norm.join(' '))
                if (added) {
                    algUsed = added
                    prefs.recordDetected(key, added)
                    useDisplayStore().showToast(
                        i18n.global.t('timer.alg_added_toast', {alg: show(added)}), 'success')
                }
            }
        }
        return algUsed
    }

    // Smart cube: recall / execution split of the attempt that just ended, as
    // the fields stored with the solve. Empty when there was no cube (or
    // nothing to measure), so a timer solve carries none of them.
    /** @returns {import('@/helpers/solve_timing').StoredSolveTiming} */
    const consumeSolveTiming = () => {
        const bt = useBluetoothCubeStore()
        const raw = bt.connected && bt.consumeSolveTiming ? bt.consumeSolveTiming() : null
        const timing = raw ? computeSolveTiming(raw.armedAt, raw.moves, raw.solvedAt) : null
        if (!timing) return {}
        /** @type {import('@/helpers/solve_timing').StoredSolveTiming} */
        const out = {
            execMs: Math.round(timing.execMs),
            moves: timing.moves,
            maxPauseMs: Math.round(timing.maxPauseMs),
        }
        if (timing.recallMs != null) out.recallMs = Math.round(timing.recallMs)
        if (timing.tps != null) out.tps = Math.round(timing.tps * 100) / 100
        if (timing.maxPauseAfterMove != null) out.maxPauseAfterMove = timing.maxPauseAfterMove
        return out
    }

    // A wrong execution the cube diagnosed on this case (since it was armed)
    // is booked with it: the type (and the case it was confused with) goes into
    // the local stats entry, a confusion into the per-set tally.
    const bookMistake = (key) => {
        const bt = useBluetoothCubeStore()
        if (!bt.connected) return {}
        return useMistakeStore().book(key, bt.consumeMistake(key))
    }

    // Book one completed case: the session stats entry, the recap count, the
    // cloud queue, the "didn't know" flag and the SRS average. Deliberately
    // knows nothing about *which* case comes next or about the timer state
    // machine — flow mode records solves too, and drives its own advancing.
    //
    // `extra` is merged into the local stats entry only. The solves API
    // normalises `source` to "smartcube" or "timer", so a mode is marked here
    // and never in the payload.
    const recordSolve = ({key, ms, scramble = null, extra = null}) => {
        if (key == null) return null
        if (!sessionStartedAt.value) sessionStartedAt.value = Date.now()
        const index = store.stats.length
        const clientId = makeClientId()
        const bt = useBluetoothCubeStore()
        const algUsed = detectExecutedAlg(key)
        const timing = consumeSolveTiming()
        const mistake = bookMistake(key)

        store.stats.push({
            "i": index,
            "key": key,
            "scramble": scramble,
            "ms": ms,
            "clientId": clientId,
            ...timing,
            ...mistake,
            ...(extra || {})
        })
        store.keysCount[key] = (store.keysCount[key] || 0) + 1;

        // Persist the solve to the account database (queued while offline).
        useSolveSyncStore().enqueue({
            clientId,
            algset: algset.activeId,
            caseKey: key,
            ms,
            scramble,
            algUsed,
            source: bt.connected ? 'smartcube' : 'timer',
            solvedAt: new Date().toISOString(),
            // optional: only present for smart-cube solves
            ...(timing.recallMs != null ? {recallMs: timing.recallMs} : {}),
            ...(timing.execMs != null ? {execMs: timing.execMs} : {}),
            ...(timing.moves != null ? {moves: timing.moves} : {}),
            ...(timing.maxPauseMs != null ? {maxPauseMs: timing.maxPauseMs} : {}),
        })

        // Clear "Didn't know" flag so it can be re-applied next time
        delete didntKnowMap[key]

        // Update SRS data
        srsCounter.value++
        const old = srsData[key] || { a: null, n: 0, s: 0 }
        srsData[key] = {
            a: updateEma(old.a, ms / 1000),
            n: old.n + 1,
            s: srsCounter.value
        }
        writeNamespaced(srsKey, algset.activeId, srsData)
        writeNamespaced(srsCounterKey, algset.activeId, srsCounter.value)
        return {index, clientId, algUsed, timing}
    }

    // `start` / `end` (Date.now() values) default to the timer's start and
    // now; a solve that finished two cases hands each its own share.
    /** @param {{start?: number, end?: number}} [span] */
    const stopTimer = ({start = timerStarted.value, end = Date.now()} = {}) => {
        const index = store.stats.length
        if (!sessionStartedAt.value) sessionStartedAt.value = Date.now()
        if (store.currentKey !== null) {
            recordSolve({
                key: store.currentKey,
                ms: end - start,
                scramble: currentScramble.value,
            })
        }
        setRandomCase()
        timerState.value = TimerState.STOPPING;
        observingResult.value = index
    }

    // --- Untimed practice -------------------------------------------------
    // Cases done this session (in-memory; shown where the timer would be) and
    // the case just completed (drives the "last case" card with its algs).
    const untimedCount = ref(0)
    const lastPracticed = ref(null) // {key, scramble} | null

    // Complete the current case without recording a time: still runs smart-cube
    // alg detection, counts the case for recap progress, then moves on.
    const advanceCase = () => {
        if (store.currentKey == null) return
        const key = store.currentKey
        detectExecutedAlg(key)
        consumeSolveTiming() // untimed: nothing is stored, but nothing may leak into the next case
        bookMistake(key)
        store.keysCount[key]++
        untimedCount.value++
        lastPracticed.value = {key, scramble: store.currentScramble}
        // A "repeat soon" flag has done its job once the case came up again.
        unflagDidntKnow(key)
        setRandomCase()
    }

    // --- Cancellations ----------------------------------------------------
    // The case after the current one, for the smart cube: flowing into it, the
    // end of one algorithm and the start of the next can cancel, and the cube
    // then finishes both at once (see BluetoothCubeStore).
    const nextScramble = () => store.upcoming[0]?.scramble ?? null

    // Where in the last smart-cube solve the current case's algorithm ended,
    // when that solve finished the next case too. `endA`: the first case's
    // last move; `firstMoveB`: the next case's first move (Date.now() values).
    /** @param {string} key */
    const splitLastSolve = (key) => {
        const bt = useBluetoothCubeStore()
        const now = Date.now()
        const moves = bt.lastSolveMoves || []
        const times = bt.lastSolveTimes || []
        const merged = useCustomAlgsStore().mergedAlgs(key)
        const preferred = usePreferredAlgStore().resolvePreferred(key, merged)
        const algs = preferred ? [preferred, ...merged.filter(a => a !== preferred)] : merged
        const split = bt.lastSolveStart
            ? splitCombined(bt.lastSolveStart, moves, algs)
            : {k: moves.length, movesA: null, movesB: null}
        const [timingA, timingB] = splitSolveTiming(bt.lastSolveTiming, split.k)
        return {
            k: split.k, total: moves.length, movesA: split.movesA, movesB: split.movesB,
            endA: times[split.k - 1] ?? now, firstMoveB: times[split.k] ?? now,
            timingA, timingB,
        }
    }

    // Practice: one smart-cube solve finished the current case and the one
    // after it. Both are booked, each with its own moves and, timed, its own
    // time: the first up to its last move, the second from its first move.
    // The second only if it is the case the cube was armed with.
    /** @param {{timed: boolean}} options */
    const stopCombined = ({timed}) => {
        const key = store.currentKey
        if (key == null) return
        const bt = useBluetoothCubeStore()
        const expected = bt.lastSolveNext
        const split = splitLastSolve(key)
        bt.lastSolveMoves = split.movesA
        bt.lastSolveTiming = split.timingA
        if (timed) stopTimer({end: split.endA})
        else advanceCase()
        if (!expected || store.currentScramble !== expected) { bt.lastSolveTiming = null; return }
        bt.lastSolveMoves = split.movesB
        bt.lastSolveTiming = split.timingB
        if (timed) stopTimer({start: split.firstMoveB})
        else advanceCase()
    }

    watch(store, () => { writeNamespaced(storeKey, algset.activeId, store) })

    const startRecap = () => {
        resetKeysCount()
        store.mode = 'recap'
        store.recapDone = false
        store.upcoming = [] // drop non-recap picks so the queue reflects recap order
        setRandomCase()
    }

    const didntKnowMap = reactive({}) // key -> original EMA, for undo

    const flagDidntKnow = (key) => {
        const emas = store.keys.map(k => srsData[k]?.a).filter(a => a != null)
        const med = median(emas)
        if (!srsData[key]) srsData[key] = { a: null, n: 0, s: 0 }
        didntKnowMap[key] = srsData[key].a
        srsData[key].a = med * 5
        writeNamespaced(srsKey, algset.activeId, srsData)
    }

    const unflagDidntKnow = (key) => {
        if (key in didntKnowMap) {
            if (srsData[key]) srsData[key].a = didntKnowMap[key]
            delete didntKnowMap[key]
            writeNamespaced(srsKey, algset.activeId, srsData)
        }
    }

    // The "recap again" offer is dismissed by returning to the selection
    // screen — the only place the recap's scope can change.
    const clearRecapDone = () => { store.recapDone = false }

    // may be undefined
    const currentScramble = computed(() => store.currentScramble)

    return { store, srsData, didntKnowMap, sessionStartedAt, clearSession, setSelectedKeys, stats, deleteResult,
        observingResult, timerStarted, timerState, getTimerReady, startTimer, stopTimer,
        startRecap, clearRecapDone, currentScramble, casesWithZeroCount, flagDidntKnow, unflagDidntKnow,
        untimedCount, lastPracticed, advanceCase, recordSolve, commitCase,
        nextScramble, splitLastSolve, stopCombined
    }
});