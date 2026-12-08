/**
 * The tracking core: what the app makes of the turns a smart cube sends.
 *
 * Fed one turn at a time (with when it happened), it keeps a virtual cube for
 * the case on screen and says what that means: the case was armed, the first
 * solving move was made, the case is solved (alone, or together with the next
 * one across a cancellation), the user asked for a reset or a hint, or the
 * cube stands still far from solved.
 *
 * Moved out of BluetoothCubeStore unchanged, so it can be tested on its own and
 * replayed from a downloaded cube log (src/test/fixtures/cubelogs/). The store
 * keeps the Bluetooth connection, battery and liveness, and maps the events
 * below onto its refs.
 *
 * Pure: no store, no DOM, no Bluetooth, no timers. Time comes from the
 * injected clock; the far check fires from `tick(now)`, which the caller runs
 * when the time the tracker asked for (`onFarTimer`) has come.
 *
 * The observable state lives in one plain object (`state`) that the caller may
 * supply. The store passes a Vue `reactive()` object, so every change is seen
 * by watchers at exactly the point where it happens.
 */

import type {KPattern, KPuzzle} from 'cubing/kpuzzle'
import {invertMove, moveFace, moveAmount, amountToMove} from '@/helpers/scramble_utils'
import {createSpinDetector} from '@/helpers/spin_gesture'
import {piecesOff as countPiecesOff} from '@/helpers/cancellation'
import type {RawSolveTiming} from '@/helpers/solve_timing'
import type {Diagnosis} from '@/helpers/mistake_diagnosis'

/**
 * 'idle'          : nothing to track
 * 'scrambling'    : the user is reproducing the scramble on the physical cube
 * 'awaiting_solve': letter-pair arming: the virtual cube is already scrambled,
 *                   waiting for the first solving move (timer not started yet)
 * 'solving'       : tracking the solution; the cube returning to solved ends it
 */
export type Phase = 'idle' | 'scrambling' | 'awaiting_solve' | 'solving'

export interface PendingFaceTurn {
    face: string
    /** quarter turns mod 4 */
    accumulated: number
    moves: string[]
    direction: 'forward' | 'backward'
}

export interface TrackerState {
    phase: Phase
    scrambleMoves: string[]
    position: number
    correctionMoves: string[]
    pendingFaceTurn: PendingFaceTurn | null
    /** when true, incoming turns are ignored */
    paused: boolean
    /** letter-pair arming: the cube stands still clearly unsolved */
    tooFarFromSolved: boolean
    /** what went wrong, once the far check fired; cleared by every turn */
    diagnosis: Diagnosis | null
}

export const createTrackerState = (): TrackerState => ({
    phase: 'idle',
    scrambleMoves: [],
    position: 0,
    correctionMoves: [],
    pendingFaceTurn: null,
    paused: false,
    tooFarFromSolved: false,
    diagnosis: null,
})

/** When a solving move arrived (`t`, local clock) and happened (`c`, cube clock). */
interface Stamp {t: number, c: number | null}

export type TrackerEvent =
    /** the virtual cube was set up for a case: by arm(), rearm(), by finishing
     *  the scramble (normal arming), or by undoing an attempt back to the start */
    | {
        type: 'armed'
        how: 'arm' | 'rearm' | 'scrambled' | 'undone'
        phase: Phase
        /** turns replayed from the carry (arm only) */
        carried: number
        /** with how 'arm': the case's scramble and the next case's */
        scramble?: string
        next?: string | null
    }
    | {type: 'firstMove', move: string}
    | {
        type: 'solved'
        /** the next case was finished with this one (cancellation) */
        combined: boolean
        moves: string[]
        /** wall-clock arrival time of each move */
        times: number[]
        timing: RawSolveTiming
        /** the case's scrambled state, where the solve began */
        start: KPattern | null
        /** with `combined`: the scramble of the next case it finished */
        next: string | null
    }
    | {type: 'reset'}
    | {type: 'hint'}
    | {type: 'far', off: number, diagnosis: Diagnosis | null}
    /** a turn the cube reported and took back (taken_back_turn.ts) */
    | {type: 'doubt', raw: string}
    | {type: 'doubtSolved', turn: string}
    /** after every turn handed to turn(), for logging */
    | {type: 'turn', raw: string, from: Phase, to: Phase, tag: TurnTag, cubeTime: number | null}

/** What turn() did with a turn when it did not just track it. */
export type TurnTag = 'paused' | 'reset' | 'hint' | undefined

export interface TrackerDeps {
    /** letter-pair arming (flow, or the setting): read whenever it matters */
    letterPair: () => boolean
    /** the cube-orientation remap, or null for none: read on every turn */
    remap?: () => ((move: string) => string) | null
    /** local clock in ms (performance.now in the app) */
    now?: () => number
    /** wall clock in ms (Date.now in the app), for the solve's move times */
    wall?: () => number
    /** names a wrong execution once the far check fires */
    diagnose?: (start: KPattern | null, pattern: KPattern, moves: string[]) => Diagnosis | null
    onEvent?: (event: TrackerEvent) => void
    /** the far check wants tick(dueAt) at `dueAt` (null: not any more) */
    onFarTimer?: (dueAt: number | null) => void
    /** where the observable state lives (default: a fresh plain object) */
    state?: TrackerState
}

/** Turns made after a solve are replayed onto a case armed within this time. */
export const CARRY_MS = 1000
/** At most this many alternative cubes for turns the cube took back. */
export const MAX_DOUBTED = 4
/** Idle time before flagging a likely wrong alg. */
export const FAR_IDLE_MS = 2000
/** Minimum misplaced pieces to count as "far". */
export const FAR_PIECES_THRESHOLD = 3

const defaultNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export const createCubeTracker = (deps: TrackerDeps) => {
    const state = deps.state ?? createTrackerState()
    const now = deps.now ?? defaultNow
    const wall = deps.wall ?? (() => Date.now())
    const emit = (e: TrackerEvent) => deps.onEvent?.(e)
    const letterPair = () => deps.letterPair()

    let solveMoves: string[] = []      // moves made since the solving phase began
    let solveMoveTimes: number[] = []  // wall-clock arrival of each of solveMoves
    // Recall / execution timing (see solve_timing.ts). Parallel to solveMoves.
    // `armedAt` is when the case was put in front of the user with the cube ready.
    let solveMoveClock: Stamp[] = []
    let armedAt: number | null = null

    let cubePattern: KPattern | null = null
    let solvedPattern: KPattern | null = null
    // expectedPatterns[k] = pattern after applying scrambleMoves[0..k-1] to solved.
    // Used by reconcileState() to snap position/corrections to the physical cube state.
    let expectedPatterns: KPattern[] = []

    const computeExpectedPatterns = (kpuzzle: KPuzzle) => {
        let p = kpuzzle.defaultPattern()
        expectedPatterns = [p]
        for (const m of state.scrambleMoves) {
            try { p = p.applyMove(m) } catch (_) {}
            expectedPatterns.push(p)
        }
    }

    // The fully-scrambled state: where the solve (the algorithm) begins.
    const startPattern = (): KPattern | null =>
        expectedPatterns.length > 0 ? expectedPatterns[expectedPatterns.length - 1] : null

    // --- Turns between two cases --------------------------------------------
    // Arming the next case is asynchronous, and QiYi cubes deliver several
    // turns in one packet under fast turning. Flowing from one case into the
    // next, the solving turn and the first turns of the next case can arrive
    // together, before the next case is armed; arming would then drop them and
    // the next case could never come back to solved. Turns made after a solve
    // are therefore kept and replayed onto the next case, if it is armed soon
    // after (it normally is within the same task). Letter-pair arming only:
    // there the next case starts from wherever the cube is.
    interface Carried {move: string, cubeTime: number | null, at: number}
    let carry: {at: number, moves: Carried[]} | null = null
    // what prepare() found in the carry, for arm() to replay
    let pendingCarry: {at: number, moves: Carried[]} | null = null

    // --- Cancellations -------------------------------------------------------
    // Flowing into the next case, the end of one algorithm and the start of
    // the next can cancel, and the cube for the current case then never passes
    // through solved. When the caller names the case after this one, a second
    // virtual cube starts from both scrambles applied (the next case's, then
    // this one's): the user's moves bring it to solved exactly when both cases
    // are done, however the moves between them cancelled. Without a
    // cancellation the current case reaches solved first and finishes as
    // usual, so nothing changes for anyone who does not cancel.
    let nextScramble: string | null = null
    let armedScramble = ''
    let comboPattern: KPattern | null = null

    const initCombo = (kpuzzle: KPuzzle) => {
        let comboStart: KPattern | null = null
        if (nextScramble && letterPair() && state.scrambleMoves.length > 0) {
            try {
                comboStart = kpuzzle.defaultPattern()
                    .applyAlg(nextScramble).applyAlg(state.scrambleMoves.join(' '))
            } catch (_) { comboStart = null }
            // The next case undoes this one (a case followed by its inverse):
            // the combined cube starts solved and would go off on any
            // net-identity wobble. Both still finish one after the other.
            if (comboStart && comboStart.isIdentical(kpuzzle.defaultPattern())) comboStart = null
        }
        comboPattern = comboStart
    }

    // --- Turns the cube took back (QiYi, see taken_back_turn.ts) ------------
    // When the cube reports a turn that its own state then denies, the case is
    // also followed as if that face had turned, either way. Each entry is such
    // an alternative virtual cube; `at` is where in solveMoves the turn would
    // have been, so a solve through it records the alg as executed.
    let doubted: {turn: string, at: number, pattern: KPattern}[] = []

    const remapped = (raw: string): string => {
        const remap = deps.remap?.()
        return remap ? remap(raw) : raw
    }

    /** The cube reported `rawMove` and then took it back. */
    const doubtTurn = (rawMove: string) => {
        if (state.phase !== 'solving' || !cubePattern || !solvedPattern) return
        const face = moveFace(remapped(rawMove))
        for (const turn of [face, face + "'"]) {
            try { doubted.push({turn, at: solveMoves.length, pattern: cubePattern.applyMove(turn)}) } catch (_) {}
        }
        if (doubted.length > MAX_DOUBTED) doubted = doubted.slice(-MAX_DOUBTED)
        emit({type: 'doubt', raw: rawMove})
        checkSolved()
    }

    // Cube reached solved: freeze the executed moves for alg detection and
    // finish the attempt. `combined`: the next case was finished with it.
    const finishSolve = (combined = false) => {
        if (letterPair()) carry = {at: now(), moves: []}
        emit({
            type: 'solved',
            combined,
            moves: solveMoves.slice(),
            times: solveMoveTimes.slice(),
            timing: {
                armedAt,
                moves: solveMoves.map((move, i) => ({move, ...solveMoveClock[i]})),
                solvedAt: solveMoveClock.length ? solveMoveClock[solveMoveClock.length - 1].t : now(),
            } as RawSolveTiming,
            start: startPattern(),
            next: combined ? nextScramble : null,
        })
        solveMoves = []
        solveMoveTimes = []
        solveMoveClock = []
        doubted = []
        state.phase = 'idle'
    }

    // After a solving move: done, done together with the next case, or not yet.
    const checkSolved = (): boolean => {
        if (!cubePattern || !solvedPattern) return false
        if (cubePattern.isIdentical(solvedPattern)) { finishSolve(); return true }
        if (comboPattern && comboPattern.isIdentical(solvedPattern)) { finishSolve(true); return true }
        const hit = doubted.find(d => d.pattern.isIdentical(solvedPattern!))
        if (hit) {
            solveMoves.splice(hit.at, 0, hit.turn)
            solveMoveTimes.splice(hit.at, 0, solveMoveTimes[hit.at - 1] ?? wall())
            solveMoveClock.splice(hit.at, 0, solveMoveClock[hit.at - 1] ?? {t: now(), c: null})
            emit({type: 'doubtSolved', turn: hit.turn})
            finishSolve()
            return true
        }
        return false
    }

    // --- "Too far from solved" detection (letter-pair arming) ---------------

    // How many edge/corner pieces (ignoring centers) are out of place relative
    // to solved. 0 = solved; a wrong LTCT alg leaves at least 3 off.
    const piecesOff = (pattern: KPattern): number => {
        try {
            return countPiecesOff(pattern, solvedPattern!)
        } catch (_) {
            return 99 // if we can't tell, assume far so the hint can still show
        }
    }

    let farDueAt: number | null = null
    const setFarDue = (due: number | null) => {
        farDueAt = due
        deps.onFarTimer?.(due)
    }
    const clearFarCheck = () => { if (farDueAt !== null) setFarDue(null) }

    // After each solving move, (re)arm an idle check. If the user stops with
    // the cube clearly unsolved, surface the reset hint.
    const scheduleFarCheck = () => {
        farDueAt = null
        setFarDue(letterPair() ? now() + FAR_IDLE_MS : null)
    }

    /** The clock moved on to `at`: run the far check once it is due. */
    const tick = (at: number = now()) => {
        if (farDueAt === null || at < farDueAt) return
        farDueAt = null
        if (state.phase === 'solving' && cubePattern && solvedPattern
            && !cubePattern.isIdentical(solvedPattern)
            && piecesOff(cubePattern) >= FAR_PIECES_THRESHOLD) {
            const d = deps.diagnose ? deps.diagnose(startPattern(), cubePattern, solveMoves) : null
            state.diagnosis = d
            emit({type: 'far', off: piecesOff(cubePattern), diagnosis: d})
            state.tooFarFromSolved = true
        }
    }

    // "Reset this case": a full spin of the bottom (D) or top (U) layer, and
    // "show me the algorithm": a full spin of the left (L) layer. Both are
    // net-identity, so they never appear in real algs and leave the cube state
    // untouched. The turns have to follow each other quickly (see
    // spin_gesture.ts), so the last turn of a failed attempt is not counted
    // into the spin that follows it.
    const resetGesture = createSpinDetector(['D', 'U'])
    const hintGesture = createSpinDetector(['L'])

    // After every physical move, check whether the cube now matches any expected
    // scramble state near the current position. If it does, snap position and
    // clear correction/pending state: this makes slice moves, out-of-order
    // commuting moves, and other "noise" self-heal as soon as the cube reaches
    // a state consistent with the scramble.
    const reconcileState = () => {
        if (!cubePattern || expectedPatterns.length === 0) return
        // Fast path: already at the expected state for current position
        if (cubePattern.isIdentical(expectedPatterns[state.position])) {
            if (state.correctionMoves.length > 0) state.correctionMoves = []
            if (state.pendingFaceTurn !== null) state.pendingFaceTurn = null
            return
        }
        // Scan forward first (advance on matching state)
        for (let k = state.position + 1; k < expectedPatterns.length; k++) {
            if (cubePattern.isIdentical(expectedPatterns[k])) {
                state.position = k
                state.correctionMoves = []
                state.pendingFaceTurn = null
                if (state.position >= state.scrambleMoves.length) state.phase = 'solving'
                return
            }
        }
        // Scan backward (user undid previous moves)
        for (let k = state.position - 1; k >= 0; k--) {
            if (cubePattern.isIdentical(expectedPatterns[k])) {
                state.position = k
                state.correctionMoves = []
                state.pendingFaceTurn = null
                return
            }
        }
    }

    // Set up the virtual cube for the current scramble. In normal mode the
    // virtual cube starts solved and the user reproduces the scramble; in
    // letter-pair mode the virtual cube is set directly to the scrambled state so
    // the user can execute the solution immediately (the physical cube can be in
    // any state: only relative moves are tracked).
    const initVirtualState = (kpuzzle: KPuzzle) => {
        solvedPattern = kpuzzle.defaultPattern()
        carry = null
        state.correctionMoves = []
        state.pendingFaceTurn = null
        state.tooFarFromSolved = false
        state.diagnosis = null
        resetGesture.clear()
        hintGesture.clear()
        solveMoves = []
        solveMoveTimes = []
        solveMoveClock = []
        armedAt = null
        doubted = []
        clearFarCheck()
        computeExpectedPatterns(kpuzzle)
        initCombo(kpuzzle)

        if (letterPair() && state.scrambleMoves.length > 0) {
            // Jump the virtual cube straight to the fully-scrambled state.
            cubePattern = expectedPatterns[expectedPatterns.length - 1]
            state.position = state.scrambleMoves.length
            state.phase = 'awaiting_solve'
            armedAt = now()
        } else {
            cubePattern = solvedPattern
            state.position = 0
            state.phase = state.scrambleMoves.length > 0 ? 'scrambling' : 'idle'
        }
    }

    /**
     * First half of arming a case, synchronous: take the scramble (and the
     * case after it, so a cancellation into it can be recognised) and keep
     * the turns made since the last solve for arm() to replay.
     */
    const prepare = (scramble: string, next: string | null = null) => {
        armedScramble = scramble
        state.scrambleMoves = scramble.split(' ').filter(m => m.length > 0)
        nextScramble = next || null
        pendingCarry = carry
    }

    /**
     * Second half: set up the virtual cube. Turns that arrived since the last
     * solve (also while the puzzle was loading) are replayed onto the case
     * when it was armed letter-pair style soon enough after that solve.
     */
    const arm = (kpuzzle: KPuzzle) => {
        const pending = pendingCarry
        pendingCarry = null
        initVirtualState(kpuzzle)
        const replay = !!pending && state.phase === 'awaiting_solve' && now() - pending.at <= CARRY_MS
        emit({
            type: 'armed', how: 'arm', phase: state.phase, carried: replay ? pending!.moves.length : 0,
            scramble: armedScramble, next: nextScramble,
        })
        if (replay) {
            for (const t of pending!.moves) turn(t.move, t.cubeTime, t.at)
        }
    }

    /**
     * Re-arm the current case from the beginning. In normal mode this resets
     * the virtual cube to solved (re-sync after the physical cube is back to
     * solved); in letter-pair mode it re-scrambles the virtual cube so the case
     * can be attempted again.
     */
    const rearm = (kpuzzle: KPuzzle) => {
        state.paused = false
        initVirtualState(kpuzzle)
        emit({type: 'armed', how: 'rearm', phase: state.phase, carried: 0})
    }

    /** Stop tracking: nothing armed, nothing remembered. */
    const reset = () => {
        state.phase = 'idle'
        state.scrambleMoves = []
        state.position = 0
        state.correctionMoves = []
        state.pendingFaceTurn = null
        state.paused = false
        state.tooFarFromSolved = false
        state.diagnosis = null
        resetGesture.clear()
        hintGesture.clear()
        solveMoves = []
        solveMoveTimes = []
        solveMoveClock = []
        armedAt = null
        clearFarCheck()
        cubePattern = null
        solvedPattern = null
        expectedPatterns = []
        nextScramble = null
        comboPattern = null
        doubted = []
        carry = null
        pendingCarry = null
    }

    const pause = () => { state.paused = true }
    const resume = () => { state.paused = false }

    const advancePosition = () => {
        state.position++
        if (state.position >= state.scrambleMoves.length) {
            state.phase = 'solving'
        }
    }

    /**
     * One turn as the cube sent it. `cubeTime`: when the cube says the turn
     * happened, in ms on its own clock, or null when it does not report one
     * (see spin_gesture.ts). `arrivedAt`: when the turn reached the app (local
     * clock); given for turns replayed from the carry, which arrived earlier.
     */
    const turn = (rawMove: string, cubeTime: number | null = null, arrivedAt: number | null = null): TurnTag => {
        const from = state.phase
        const tag = applyTurn(rawMove, cubeTime, arrivedAt)
        emit({type: 'turn', raw: rawMove, from, to: state.phase, tag, cubeTime: cubeTime ?? null})
        return tag
    }

    const applyTurn = (rawMove: string, cubeTime: number | null, arrivedAt: number | null): TurnTag => {
        if (state.paused) return 'paused'
        const at = arrivedAt ?? now()
        const stamp = {t: at, c: cubeTime ?? null}
        if (carry && state.phase === 'idle' && now() - carry.at <= CARRY_MS) {
            carry.moves.push({move: rawMove, cubeTime, at})
        }

        // Remap move based on cube orientation setting
        const move = remapped(rawMove)

        // Track cube state in the user/scramble frame (remapped move). Slice
        // moves (M/S/E) and rotations are understood by cubing.js and will
        // update the pattern correctly.
        if (cubePattern) {
            try { cubePattern = cubePattern.applyMove(move) } catch (_) {}
        }
        if (comboPattern) {
            try { comboPattern = comboPattern.applyMove(move) } catch (_) {}
        }
        for (const d of doubted) {
            try { d.pattern = d.pattern.applyMove(move) } catch (_) {}
        }

        // Reset gesture: a full 360 degree spin of the bottom layer re-arms
        // the case. It's net-identity, so the cube state is unchanged; the
        // caller re-arms (rearm()) on the event.
        const time = {cube: cubeTime ?? null, local: now()}
        if (resetGesture.push(move, time)) {
            emit({type: 'reset'})
            return 'reset'
        }

        // Help gesture: a full spin of the left layer reveals the alg.
        // Net-identity, so the cube state is unchanged; strip the gesture's
        // stray L moves from the solution recording so alg detection is intact.
        if (hintGesture.push(move, time)) {
            if (state.phase === 'solving') {
                while (solveMoves.length && moveFace(solveMoves[solveMoves.length - 1]) === 'L') {
                    solveMoves.pop()
                    solveMoveTimes.pop()
                    solveMoveClock.pop()
                }
            }
            emit({type: 'hint'})
            return 'hint'
        }

        const wasScrambling = state.phase === 'scrambling'

        if (state.phase === 'scrambling') {
            processScrambleMove(move)
            // State-based reconciliation: if the physical cube is in a valid
            // intermediate scramble state, snap to it and drop any noise
            // corrections. This is what makes slice moves and out-of-order
            // commuting moves self-heal.
            reconcileState()
        } else if (state.phase === 'awaiting_solve') {
            // Letter-pair mode or a restarted measurement: the first move
            // begins the solution. Switch to 'solving' (which starts the
            // timer) and immediately check for the (degenerate) case where
            // one move already solves it.
            emit({type: 'firstMove', move})
            state.phase = 'solving'
            solveMoves = [move]
            solveMoveTimes = [wall()]
            solveMoveClock = [stamp]
            checkSolved()
        } else if (state.phase === 'solving') {
            solveMoves.push(move)
            solveMoveTimes.push(wall())
            solveMoveClock.push(stamp)
            const start = startPattern()
            if (checkSolved()) {
                // done (alone or together with the next case)
            } else if (start && cubePattern && cubePattern.isIdentical(start)) {
                // The user undid their mistakes all the way back to the case's
                // start position: restart the measurement (and the executed-
                // move recording) from scratch; the next move re-starts the
                // timer.
                solveMoves = []
                solveMoveTimes = []
                solveMoveClock = []
                armedAt = at
                doubted = []
                emit({type: 'armed', how: 'undone', phase: 'awaiting_solve', carried: 0})
                state.phase = 'awaiting_solve'
            }
        }

        // When the scramble just completed and we've entered the solving phase,
        // drop the reset-gesture buffer. Otherwise D-layer moves at the end of
        // the scramble would carry over and combine with the first moves of the
        // user's algorithm (e.g. a scramble ending in D2 and an alg starting with
        // D2 would look like a D2 D2 reset gesture). Resetting after the scramble
        // therefore requires a fresh full spin (D4/U4), while resetting *during*
        // the scramble keeps working.
        if (wasScrambling && state.phase === 'solving') {
            resetGesture.clear()
            hintGesture.clear()
            // Normal mode: the case is armed once the scramble is on the cube.
            armedAt = at
            emit({type: 'armed', how: 'scrambled', phase: 'solving', carried: 0})
        }

        // Refresh the "too far from solved" hint: any move clears it and re-arms
        // the idle check (which only fires while still solving and unsolved).
        state.tooFarFromSolved = false
        state.diagnosis = null
        scheduleFarCheck()
        return undefined
    }

    const processScrambleMove = (move: string): void => {
        // Priority 1: Pending face turn (forward or backward)
        if (state.pendingFaceTurn) {
            const pending = state.pendingFaceTurn
            const isBackward = pending.direction === 'backward'
            const expected = isBackward
                ? invertMove(state.scrambleMoves[state.position - 1])
                : state.scrambleMoves[state.position]

            if (moveFace(move) === pending.face) {
                const newAcc = (pending.accumulated + moveAmount(move)) % 4
                if (newAcc === moveAmount(expected)) {
                    state.pendingFaceTurn = null
                    if (isBackward) {
                        state.position--
                    } else {
                        advancePosition()
                    }
                } else if (newAcc === 0) {
                    state.pendingFaceTurn = null
                } else {
                    state.pendingFaceTurn = {
                        ...pending,
                        accumulated: newAcc,
                        moves: [...pending.moves, move]
                    }
                }
            } else {
                const pendingMoves = pending.moves
                state.pendingFaceTurn = null
                for (const m of pendingMoves) {
                    state.correctionMoves.push(invertMove(m))
                }
                processScrambleMove(move)
            }
            return
        }

        // Priority 2: Corrections (immediate merge for same-face moves)
        if (state.correctionMoves.length > 0) {
            const last = state.correctionMoves[state.correctionMoves.length - 1]
            if (move === last) {
                state.correctionMoves.pop()
            } else if (moveFace(move) === moveFace(last)) {
                const merged = (moveAmount(last) + moveAmount(invertMove(move))) % 4
                if (merged === 0) {
                    state.correctionMoves.pop()
                } else {
                    state.correctionMoves[state.correctionMoves.length - 1] =
                        amountToMove(moveFace(last), merged)
                }
            } else {
                state.correctionMoves.push(invertMove(move))
            }
            return
        }

        // Priority 3: Normal scramble matching
        if (state.position < state.scrambleMoves.length) {
            const expected = state.scrambleMoves[state.position]
            if (move === expected) {
                advancePosition()
            } else if (moveFace(move) === moveFace(expected)) {
                state.pendingFaceTurn = {
                    face: moveFace(move),
                    accumulated: moveAmount(move),
                    moves: [move],
                    direction: 'forward'
                }
            } else {
                // Out-of-order / unrelated move: record as a correction.
                // reconcileState() snaps position forward when the physical
                // cube state matches a later expectedPattern, which covers
                // arbitrary commuting-move reorderings.
                if (tryBackward(move)) return
                state.correctionMoves.push(invertMove(move))
            }
        }
    }

    // Check if move undoes the previous scramble move (go backward)
    const tryBackward = (move: string): boolean => {
        if (state.position === 0) return false
        const prevMove = state.scrambleMoves[state.position - 1]
        const undoMove = invertMove(prevMove)
        if (move === undoMove) {
            state.position--
            return true
        }
        if (moveFace(move) === moveFace(undoMove)) {
            state.pendingFaceTurn = {
                face: moveFace(move),
                accumulated: moveAmount(move),
                moves: [move],
                direction: 'backward'
            }
            return true
        }
        return false
    }

    return {
        state,
        prepare,
        arm,
        rearm,
        reset,
        pause,
        resume,
        turn,
        doubtTurn,
        tick,
        /** the solved pattern of the armed case, or null */
        get solved(): KPattern | null { return solvedPattern },
        /** edge/corner pieces off for the case's cube and the combined one */
        distance(): {off?: number, combo?: number} {
            const out: {off?: number, combo?: number} = {}
            if (cubePattern && solvedPattern) out.off = countPiecesOff(cubePattern, solvedPattern)
            if (comboPattern && solvedPattern) out.combo = countPiecesOff(comboPattern, solvedPattern)
            return out
        },
        get farDueAt(): number | null { return farDueAt },
    }
}

export type CubeTracker = ReturnType<typeof createCubeTracker>
