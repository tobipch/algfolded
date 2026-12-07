// Splits one smart-cube solve into recall and execution.
//
// recall    : the case was on screen and the cube armed, until the first move
// execution : the first move until the cube reached solved
//
// Pure: no store, no DOM. All times are on one clock (performance.now() in
// the app), in milliseconds.

/** A recall longer than this is a pause (phone, drink, chat), not a recall. */
export const MAX_RECALL_MS = 20000

export interface TimedMove {
    move: string
    t: number
}

export interface SolveTiming {
    /** armed until the first move; null when unknown or longer than MAX_RECALL_MS */
    recallMs: number | null
    /** first move until solved */
    execMs: number
    /** moves as the cube reported them */
    moves: number
    /** moves per second of execution; null when execution took no time */
    tps: number | null
    /** longest gap between two consecutive moves; 0 with fewer than two moves */
    maxPauseMs: number
    /** 1-based number of the move the longest gap followed; null without a gap */
    maxPauseAfterMove: number | null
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

    const execMs = Math.max(0, solvedAt - first)

    let maxPauseMs = 0
    let maxPauseAfterMove: number | null = null
    for (let i = 1; i < moves.length; i++) {
        const gap = moves[i].t - moves[i - 1].t
        if (gap > maxPauseMs) {
            maxPauseMs = gap
            maxPauseAfterMove = i // the gap follows move number i (1-based)
        }
    }

    return {
        recallMs,
        execMs,
        moves: moves.length,
        tps: execMs > 0 ? moves.length / (execMs / 1000) : null,
        maxPauseMs,
        maxPauseAfterMove,
    }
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
