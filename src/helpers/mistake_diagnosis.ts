// What did the user do instead? Pure diagnosis of a wrong execution.
//
// The cube stands still in a state the case cannot reach. From the case's
// start state and the state the cube is in now this works out the effect of
// what was executed and names it, but only when there is an exact match:
//
//   inverse     the effect is the inverse of the case (BA instead of AB)
//   other_case  the effect is the alg of another case of the same set
//   almost      at most two outer moves away from solved
//   diverged    the executed moves follow one of the case's algs for at
//               least two moves, then go somewhere else
//   unknown     anything else; no cause is guessed
//
// Executing the alg of case X has the effect invert(scramble_X). One map from
// that effect to the case id is built per case list (lazily, on the first
// mistake) and reused for every later lookup.
//
// States are compared on edges and corners only, so a centre orientation
// never decides anything.

import type {KPattern, KPuzzle} from 'cubing/kpuzzle'
// @ts-ignore -- plain JS helper
import {algToFaceMoves, normalizeMoves} from '@/helpers/alg_match'
// @ts-ignore -- plain JS helper
import {inverseScramble} from '@/helpers/scramble_utils'

export interface DiagnosisCase {
    id: string
    scrambles: string[]
    /** hierarchy path; used to name the letter that differs */
    path?: string[]
}

export interface DifferingTarget {
    /** position of the target in the case's last path segment (0 = first letter) */
    position: number
    /** sticker the case asked for */
    expected: string
    /** sticker the executed alg went to instead */
    actual: string
}

export type Diagnosis =
    | {type: 'inverse'}
    | {type: 'other_case', caseId: string, differingTargets: DifferingTarget[]}
    | {type: 'almost', missing: string[]}
    | {type: 'diverged', algIndex: number, correctMoves: number, expected: string | null, actual: string | null}
    | {type: 'unknown', piecesOff: number}

export type MistakeType = Diagnosis['type']

export interface DiagnoseInput {
    kpuzzle: KPuzzle
    /** the case's start state (the virtual cube right after arming) */
    start: KPattern
    /** the state the cube is in now */
    current: KPattern
    /** every case of the active set */
    cases: DiagnosisCase[]
    caseId: string
    inverseId?: string | null
    /** outer moves executed since the case was armed */
    executed?: string[]
    /** the case's algs, in the order they should be preferred */
    algs?: string[]
}

/** Minimum number of matching moves before a divergence is reported. */
export const MIN_DIVERGED_PREFIX = 2

const OUTER_MOVES: string[] = ['U', 'D', 'F', 'B', 'L', 'R'].flatMap(f => [f, f + "'", f + '2'])

/** A key of a state that ignores the centres. */
export const stateKey = (pattern: KPattern): string => {
    const parts: string[] = []
    const data = pattern.patternData
    for (const orbit of Object.keys(data).sort()) {
        if (/CENTER/i.test(orbit)) continue
        const o = data[orbit]
        parts.push(orbit + ':' + o.pieces.join(',') + '/' + o.orientation.join(','))
    }
    return parts.join('|')
}

/** Edge and corner pieces not where solved has them. 0 = solved. */
export const countPiecesOff = (pattern: KPattern, solved: KPattern): number => {
    let off = 0
    const a = pattern.patternData, b = solved.patternData
    for (const orbit in a) {
        if (/CENTER/i.test(orbit)) continue
        const oa = a[orbit], ob = b[orbit]
        for (let i = 0; i < oa.pieces.length; i++) {
            if (oa.pieces[i] !== ob.pieces[i] || (oa.orientation[i] ?? 0) !== (ob.orientation[i] ?? 0)) off++
        }
    }
    return off
}

// effect key -> case id, one map per case list. A WeakMap so a stale list
// (algset switched, buffer order changed) is dropped together with its map.
const indexCache = new WeakMap<object, Map<string, string>>()

/** The map from "effect of this case's alg" to the case id, built once per list. */
export const effectIndex = (kpuzzle: KPuzzle, cases: DiagnosisCase[]): Map<string, string> => {
    const cached = indexCache.get(cases)
    if (cached) return cached
    const solved = kpuzzle.defaultPattern()
    const map = new Map<string, string>()
    for (const c of cases) {
        const scramble = c.scrambles?.[0]
        if (!scramble) continue
        try {
            const key = stateKey(solved.applyAlg(inverseScramble(scramble)))
            if (!map.has(key)) map.set(key, c.id)
        } catch (_) { /* unparseable scramble: this case cannot be named */ }
    }
    indexCache.set(cases, map)
    return map
}

// The targets of a case: the last path segment, split per sticker.
const targetsOf = (c: DiagnosisCase | undefined): string[] =>
    c?.path?.length ? c.path[c.path.length - 1].split('·') : []

/** Which targets of `actual` differ from the ones `expected` asked for. */
export const differingTargets = (expected: DiagnosisCase | undefined, actual: DiagnosisCase | undefined): DifferingTarget[] => {
    const e = targetsOf(expected), a = targetsOf(actual)
    const out: DifferingTarget[] = []
    for (let i = 0; i < Math.max(e.length, a.length); i++) {
        if (e[i] !== a[i]) out.push({position: i, expected: e[i] ?? '', actual: a[i] ?? ''})
    }
    return out
}

/** Moves (at most two, outer faces only) that would solve `current`, or null. */
export const solvingMoves = (current: KPattern, solved: KPattern): string[] | null => {
    const goal = stateKey(solved)
    for (const m of OUTER_MOVES) {
        if (stateKey(current.applyMove(m)) === goal) return [m]
    }
    for (const m1 of OUTER_MOVES) {
        const p1 = current.applyMove(m1)
        for (const m2 of OUTER_MOVES) {
            if (m2[0] === m1[0]) continue // same face: covered by one move
            if (stateKey(p1.applyMove(m2)) === goal) return [m1, m2]
        }
    }
    return null
}

/**
 * The longest start of one of `algs` the executed moves follow, if it is at
 * least MIN_DIVERGED_PREFIX moves long. Both sides are compared as outer-move
 * sequences in canonical form, so R R and R2 are the same.
 */
export const divergence = (executed: string[], algs: string[]) => {
    const exec: string[] = normalizeMoves(executed)
    let best: {algIndex: number, correctMoves: number, expected: string | null, actual: string | null} | null = null
    algs.forEach((alg, algIndex) => {
        const face = algToFaceMoves(alg)
        if (!face) return
        const target: string[] = normalizeMoves(face)
        let n = 0
        while (n < exec.length && n < target.length && exec[n] === target[n]) n++
        if (n < MIN_DIVERGED_PREFIX) return
        // The whole alg done and more: that would have solved the cube, so it
        // is not a divergence from this alg.
        if (n >= target.length) return
        if (!best || n > best.correctMoves) {
            best = {algIndex, correctMoves: n, expected: target[n] ?? null, actual: exec[n] ?? null}
        }
    })
    return best as {algIndex: number, correctMoves: number, expected: string | null, actual: string | null} | null
}

export const diagnoseMistake = (input: DiagnoseInput): Diagnosis => {
    const {kpuzzle, start, current, cases, caseId, inverseId = null, executed = [], algs = []} = input
    const solved = kpuzzle.defaultPattern()

    // The effect of what was executed: current = start * effect.
    let effectKey: string | null = null
    try {
        const ts = start.experimentalToTransformation()
        const tc = current.experimentalToTransformation()
        if (ts && tc) effectKey = stateKey(ts.invert().applyTransformation(tc).toKPattern())
    } catch (_) { /* fall through to the move-based checks */ }

    if (effectKey !== null) {
        // The inverse alg undoes the case's alg, so its effect is the
        // scramble itself: the start state as seen from solved.
        if (effectKey === stateKey(start) && effectKey !== stateKey(solved)) return {type: 'inverse'}
        const other = effectIndex(kpuzzle, cases).get(effectKey)
        if (other && other !== caseId) {
            if (other === inverseId) return {type: 'inverse'}
            const byId = (id: string) => cases.find(c => c.id === id)
            return {type: 'other_case', caseId: other, differingTargets: differingTargets(byId(caseId), byId(other))}
        }
    }

    const missing = solvingMoves(current, solved)
    if (missing) return {type: 'almost', missing}

    const d = divergence(executed, algs)
    if (d) return {type: 'diverged', ...d}

    return {type: 'unknown', piecesOff: countPiecesOff(current, solved)}
}
