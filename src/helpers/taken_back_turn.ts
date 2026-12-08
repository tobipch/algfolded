/**
 * A turn the cube reported and took back in the same breath.
 *
 * QiYi cubes (through btcube-web) send, with every turn, the cube's full state.
 * Now and then the two disagree: the packet names a turn, but the state it
 * carries says nothing moved. btcube-web trusts the state and appends guessed
 * turns that undo the named one, so the turn is lost for good. Seen in a user's
 * cube log on the last turn of a correctly executed case: the cube reported U'
 * where U was due and its state stayed put; the case was exactly that U away
 * from solved and never went green.
 *
 * What really happened to that face is unknown, so the store keeps the case
 * "as if the face had turned" (either way) next to the case as reported, and
 * counts the case as solved when one of them is.
 *
 * Pure: no store, no DOM.
 */

export interface PatternLike {
    applyMove(move: string): PatternLike
    isIdentical(other: PatternLike): boolean
}

/** A turn as btcube-web hands it over; guessed turns carry no cube timestamp. */
export interface LibTurn {
    move: string
    cubeTimestamp?: number | null
}

/**
 * The turn the cube took back in this packet, or null. `turns` are the turns of
 * one packet in order; `reference` is any pattern of the same puzzle, used to
 * tell whether the packet's turns cancel out.
 */
export const takenBackTurn = (turns: LibTurn[], reference: PatternLike): string | null => {
    const reported = turns.filter(t => t.cubeTimestamp != null)
    if (reported.length === 0) return null
    if (!turns.some(t => t.cubeTimestamp == null)) return null
    let p = reference
    try {
        for (const t of turns) p = p.applyMove(t.move)
    } catch (_) {
        return null
    }
    if (!p.isIdentical(reference)) return null
    return reported[reported.length - 1].move
}
