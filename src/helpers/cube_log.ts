/**
 * A diagnostic log of what the smart cube sent and what the app made of it.
 *
 * Built to find out why, now and then, a correctly executed case is not
 * recognised (seen with QiYi cubes; a D4/U4 re-arm fixes it at once, so the
 * virtual cube must have drifted from the real one). Off unless asked for, and
 * then only held in memory and downloaded by the user.
 *
 * Besides the raw events it does one check of its own. Cubes driven through
 * btcube-web report their full physical state after each packet. Starting
 * from the first reported state and applying every turn the app received, the
 * result has to equal the next reported state. When it does not, turns were
 * lost or invented between the cube and the app, and the log says so at the
 * exact packet. When it always does, the turns arrived intact and the drift is
 * the app's own doing; the move and arm events then show where.
 *
 * Pure: no store, no DOM. Patterns are compared by their data, so patterns of
 * two different cubing.js puzzle instances (the app's and the library's) can
 * be compared.
 */

export interface PatternLike {
    applyMove(move: string): PatternLike
    patternData: Record<string, {pieces: number[], orientation: number[]}>
}

/** Enough for a long practice session: roughly 200 cases. */
export const CUBE_LOG_MAX = 5000

export interface CubeLogEvent {
    /** local time in ms (performance.now), rounded to 0.1 ms */
    at: number
    /** what happened: lib, state, move, arm, solved, ... */
    k: string
    [field: string]: unknown
}

/**
 * Where a turn handed over by btcube-web came from: `live` is the turn the
 * packet was about, `history` one the cube had not sent and the library read
 * back from the packet's move history, `guessed` one the library made up to
 * reach the reported state.
 */
export type TurnSource = 'live' | 'history' | 'guessed'

export const turnSource = (event: {cubeTimestamp?: number | null, localTimestamp?: number | null}): TurnSource => {
    if (event.cubeTimestamp == null) return 'guessed'
    if (event.localTimestamp == null) return 'history'
    return 'live'
}

/** A pattern as one short string: edges, then corners, pieces and twists. */
export const compactPattern = (pattern: PatternLike): string =>
    Object.keys(pattern.patternData)
        .filter(orbit => !/CENTER/i.test(orbit))
        .sort()
        .map(orbit => {
            const o = pattern.patternData[orbit]
            return o.pieces.join(',') + '/' + o.orientation.join('')
        })
        .join(' ')

/** How many edge and corner positions differ between two patterns. */
export const patternDiff = (a: PatternLike, b: PatternLike): number => {
    let off = 0
    for (const orbit in a.patternData) {
        if (/CENTER/i.test(orbit)) continue
        const oa = a.patternData[orbit], ob = b.patternData[orbit]
        if (!ob) return Infinity
        for (let i = 0; i < oa.pieces.length; i++) {
            if (oa.pieces[i] !== ob.pieces[i] || (oa.orientation[i] ?? 0) !== (ob.orientation[i] ?? 0)) off++
        }
    }
    return off
}

export const createCubeLog = (max = CUBE_LOG_MAX, now: () => number = () => performance.now()) => {
    let events: CubeLogEvent[] = []
    let dropped = 0
    // the physical cube as the turns received so far say it should be
    let tracked: PatternLike | null = null
    let turnsSinceState = 0
    let mismatches = 0

    const push = (k: string, data: Record<string, unknown> = {}): void => {
        events.push({at: Math.round(now() * 10) / 10, k, ...data})
        if (events.length > max) {
            const cut = events.length - max
            events = events.slice(cut)
            dropped += cut
        }
    }

    /** A turn as the cube library handed it over, before the app sees it. */
    const libTurn = (move: string, event: {cubeTimestamp?: number | null, localTimestamp?: number | null}): void => {
        push('lib', {move, src: turnSource(event), ct: event.cubeTimestamp ?? null})
        if (tracked) {
            try { tracked = tracked.applyMove(move) } catch (_) { tracked = null }
        }
        turnsSinceState++
    }

    /** A state the cube reported (btcube-web: hello, sync, state, freshState). */
    const cubeState = (type: string, pattern: PatternLike): void => {
        const data: Record<string, unknown> = {type, turns: turnsSinceState}
        if (tracked) {
            const off = patternDiff(tracked, pattern)
            data.ok = off === 0
            if (off !== 0) {
                data.off = off
                data.expected = compactPattern(tracked)
                mismatches++
            }
        }
        data.pattern = compactPattern(pattern)
        push('state', data)
        // carry on from what the cube says, so the next mismatch is a new one
        tracked = pattern
        turnsSinceState = 0
    }

    const clear = (): void => {
        events = []
        dropped = 0
        tracked = null
        turnsSinceState = 0
        mismatches = 0
    }

    return {
        push,
        libTurn,
        cubeState,
        clear,
        get size() { return events.length },
        get mismatches() { return mismatches },
        /** Everything, ready to be saved as JSON. */
        dump: (meta: Record<string, unknown> = {}) => ({
            format: 'algfolded-cubelog/1',
            meta,
            dropped,
            mismatches,
            events: events.slice(),
        }),
    }
}

export type CubeLog = ReturnType<typeof createCubeLog>
