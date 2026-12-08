// Splits one smart-cube solve into recall and execution.
//
// recall    : the case was on screen and the cube armed, until the first move
// execution : the first move until the cube reached solved
//
// Pure: no store, no DOM. Times are in milliseconds. `armedAt`, `t` and
// `solvedAt` are on the browser clock (performance.now() in the app): when a
// turn *arrived*. `c` is when the cube says the turn *happened*, on the cube's
// own clock, for cubes that report it. Bluetooth delivers turns in intervals
// of 15 to 50 ms and some cubes bundle several into one packet, so arrival
// times jitter; the cube's times do not. Execution, TPS and pauses therefore
// use the cube clock when every turn of the solve has one, and fall back to
// the arrival times otherwise. Recall always uses the browser clock: arming
// happens in the browser, and a few tens of ms do not matter over seconds.

/** A recall longer than this is a pause (phone, drink, chat), not a recall. */
export const MAX_RECALL_MS = 20000

// --- slice turn metric (STM) -------------------------------------------------
//
// Any turn of any layer by any angle is one turn; rotations are not turns.
// A smart cube only reports outer-face quarter turns, so the stream is folded
// back into STM turns: consecutive turns of the same face are one turn (R R
// is R2), and opposite faces of one axis turned against each other within
// one run are one slice turn (R L' is M', R2 L2 is M2). Anything else on the
// axis (R L) stays two turns. A run that cancels out (R R') is no turn.
// Wide turns need nothing extra: the cube reports r as an L turn.

const AXIS: Record<string, string> = {U: 'UD', D: 'UD', R: 'RL', L: 'RL', F: 'FB', B: 'FB'}

const faceOf = (move: string): string | null => {
    const f = move.charAt(0)
    return f in AXIS ? f : null
}
const quarterTurns = (move: string): number => {
    const suffix = move.slice(1)
    if (suffix.startsWith('2')) return 2
    if (suffix.startsWith("'")) return 3
    return 1
}

/** Number of STM turns in a sequence of reported face turns. */
export const countStm = (moves: string[]): number => {
    let turns = 0
    let axis: string | null = null
    let amounts: Record<string, number> = {}
    const flush = () => {
        if (axis === null) return
        const nonzero = Object.values(amounts).filter(a => a % 4 !== 0)
        if (nonzero.length === 2 && (nonzero[0] + nonzero[1]) % 4 === 0) turns += 1 // a slice
        else turns += nonzero.length
        axis = null
        amounts = {}
    }
    for (const move of moves) {
        const face = faceOf(move)
        if (face === null) { flush(); turns += 1; continue }
        if (AXIS[face] !== axis) { flush(); axis = AXIS[face] }
        amounts[face] = ((amounts[face] ?? 0) + quarterTurns(move)) % 4
    }
    flush()
    return turns
}

export interface TimedMove {
    move: string
    /** arrival, browser clock */
    t: number
    /** when the cube says it happened, cube clock; null/absent when not reported */
    c?: number | null
}

/** The raw record of one solve, as the cube store hands it out. */
export interface RawSolveTiming {
    armedAt: number | null
    moves: TimedMove[]
    solvedAt: number
}

export interface SolveTiming {
    /** armed until the first move; null when unknown or longer than MAX_RECALL_MS */
    recallMs: number | null
    /** first move until solved */
    execMs: number
    /** turns in the slice turn metric (STM), see countStm */
    moves: number
    /** STM turns per second of execution; null when execution took no time */
    tps: number | null
    /** longest gap between two consecutive reported turns; 0 with fewer than two */
    maxPauseMs: number
    /** STM turn number (1-based) the longest gap followed; null without a gap */
    maxPauseAfterMove: number | null
    /** which clock execution, TPS and pauses were measured on */
    clock: 'cube' | 'local'
}

/**
 * The cube's timestamps for these turns, or null when they cannot be trusted:
 * a turn without one, time running backwards, or a span far off the arrival
 * span (a clock reset or a wrong tick rate).
 */
const cubeTimes = (moves: TimedMove[]): number[] | null => {
    const c = moves.map(m => m.c)
    if (!c.every((v): v is number => typeof v === 'number' && Number.isFinite(v))) return null
    for (let i = 1; i < c.length; i++) if (c[i] < c[i - 1]) return null
    const cubeSpan = c[c.length - 1] - c[0]
    const localSpan = moves[moves.length - 1].t - moves[0].t
    if (Math.abs(cubeSpan - localSpan) > 1000 + 0.25 * Math.max(cubeSpan, localSpan)) return null
    return c
}

/**
 * Timing of one solve. Returns null when there is nothing to measure (no
 * moves, or times that are not finite).
 */
export const computeSolveTiming = (
    armedAt: number | null | undefined,
    moves: TimedMove[] | null | undefined,
    solvedAt: number,
): SolveTiming | null => {
    if (!Array.isArray(moves) || moves.length === 0 || !Number.isFinite(solvedAt)) return null
    const first = moves[0].t
    if (!Number.isFinite(first)) return null

    let recallMs: number | null = null
    if (typeof armedAt === 'number' && Number.isFinite(armedAt)) {
        const r = first - armedAt
        recallMs = r >= 0 && r <= MAX_RECALL_MS ? r : null
    }

    const cube = cubeTimes(moves)
    const times = cube ?? moves.map(m => m.t)
    // on the cube clock the solve ends with its last turn; on the browser
    // clock it ends when the solving turn arrived
    const execMs = cube ? cube[cube.length - 1] - cube[0] : Math.max(0, solvedAt - first)

    const names = moves.map(m => m.move)
    let maxPauseMs = 0
    let pauseAt = -1
    for (let i = 1; i < moves.length; i++) {
        const gap = times[i] - times[i - 1]
        if (gap > maxPauseMs) {
            maxPauseMs = gap
            pauseAt = i
        }
    }
    // the gap follows the turns reported before it, counted in STM
    const maxPauseAfterMove = pauseAt > 0 ? Math.max(1, countStm(names.slice(0, pauseAt))) : null
    const stm = countStm(names)

    return {
        recallMs,
        execMs,
        moves: stm,
        tps: execMs > 0 ? stm / (execMs / 1000) : null,
        maxPauseMs,
        maxPauseAfterMove,
        clock: cube ? 'cube' : 'local',
    }
}

/**
 * One solve that finished two cases (a cancellation between them), split
 * after its first `k` turns. The first case keeps the arm time and ends with
 * its last turn; the second never had a recall of its own.
 */
export const splitSolveTiming = (
    raw: RawSolveTiming | null | undefined,
    k: number,
): [RawSolveTiming | null, RawSolveTiming | null] => {
    if (!raw || !Array.isArray(raw.moves)) return [null, null]
    const a = raw.moves.slice(0, k)
    const b = raw.moves.slice(k)
    return [
        a.length > 0 ? {armedAt: raw.armedAt, moves: a, solvedAt: a[a.length - 1].t} : null,
        b.length > 0 ? {armedAt: null, moves: b, solvedAt: raw.solvedAt} : null,
    ]
}

/**
 * The split as stored with a solve (rounded; a field is absent when it was not
 * measured). Old entries and timer solves carry none of these.
 */
export interface StoredSolveTiming {
    recallMs?: number
    execMs?: number
    moves?: number
    tps?: number
    maxPauseMs?: number
    maxPauseAfterMove?: number
}

/** Mean of the non-null values, null when there are none. */
export const meanOf = (values: (number | null | undefined)[]): number | null => {
    const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    return nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : null
}
