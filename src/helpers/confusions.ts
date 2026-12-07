// The tally of confusions: which case was executed when another one was asked
// for, and how often. Stored per algset by case id (not by letters), so it
// survives a change of letter scheme or buffer order.
//
// Shape: { [askedId]: { [executedId]: count } }

export type ConfusionTally = Record<string, Record<string, number>>

export interface Confusion {
    /** the case that was asked for */
    caseId: string
    /** the case whose alg was executed instead */
    confusedWith: string
    count: number
}

/** Keep only well-formed entries; anything else from storage is dropped. */
export const sanitizeConfusions = (stored: unknown): ConfusionTally => {
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
    const out: ConfusionTally = {}
    for (const [asked, inner] of Object.entries(stored as Record<string, unknown>)) {
        if (!inner || typeof inner !== 'object' || Array.isArray(inner)) continue
        for (const [executed, count] of Object.entries(inner as Record<string, unknown>)) {
            if (typeof count !== 'number' || !(count > 0)) continue
            ;(out[asked] ??= {})[executed] = Math.floor(count)
        }
    }
    return out
}

/** A new tally with one more confusion of `caseId` with `confusedWith`. */
export const addConfusion = (tally: ConfusionTally, caseId: string, confusedWith: string): ConfusionTally => {
    if (!caseId || !confusedWith || caseId === confusedWith) return tally
    const inner = {...(tally[caseId] ?? {})}
    inner[confusedWith] = (inner[confusedWith] ?? 0) + 1
    return {...tally, [caseId]: inner}
}

/** The `n` most frequent confusions, most frequent first. */
export const topConfusions = (tally: ConfusionTally, n = 5): Confusion[] => {
    const all: Confusion[] = []
    for (const [caseId, inner] of Object.entries(tally)) {
        for (const [confusedWith, count] of Object.entries(inner)) all.push({caseId, confusedWith, count})
    }
    all.sort((a, b) => b.count - a.count || a.caseId.localeCompare(b.caseId) || a.confusedWith.localeCompare(b.confusedWith))
    return all.slice(0, n)
}
