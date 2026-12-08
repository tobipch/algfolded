// @vitest-environment node
import {describe, it, expect, beforeAll} from 'vitest'
import {puzzles} from 'cubing/puzzles'
import type {KPuzzle} from 'cubing/kpuzzle'
import cornerComms from '@/assets/corner_comms.json'
import {partition, DEFAULT_CORNER_BUFFER_ORDER, type RawComm} from '@/algsets/commutators'
import type {AlgCase} from '@/algsets/types'
// @ts-ignore -- plain JS helper
import {algToFaceMoves} from '@/helpers/alg_match'
import {diagnoseMistake, effectIndex, divergence, solvingMoves, differingTargets} from '@/helpers/mistake_diagnosis'

// Real cases from the corner commutator set, partitioned with the default
// buffer order: ADM is UFL -> UBL -> LDF, AMD its inverse, ADN shares the
// buffer and the first target with ADM but goes to FDL instead of LDF.
let kpuzzle: KPuzzle
let cases: AlgCase[]
const byId = (id: string) => cases.find(c => c.id === id)!

beforeAll(async () => {
    kpuzzle = await puzzles['3x3x3'].kpuzzle()
    cases = partition(cornerComms as unknown as Record<string, RawComm>, DEFAULT_CORNER_BUFFER_ORDER)
})

// Arm `caseId`, execute `moves` on top, and diagnose the result.
const run = (caseId: string, moves: string[], extra: {inverseId?: string, algs?: string[]} = {}) => {
    const c = byId(caseId)
    const start = kpuzzle.defaultPattern().applyAlg(c.scrambles[0])
    let current = start
    for (const m of moves) current = current.applyMove(m)
    return diagnoseMistake({
        kpuzzle, start, current, cases, caseId,
        inverseId: extra.inverseId ?? null,
        executed: moves,
        algs: extra.algs ?? c.algs,
    })
}
const faceMoves = (id: string, alg = 0): string[] => algToFaceMoves(byId(id).algs[alg]) ?? []

describe('diagnoseMistake on corner comms', () => {
    it('the case paths are what the tests assume', () => {
        expect(byId('ADM').path).toEqual(['UFL', 'UBL', 'UBL·LDF'])
        expect(byId('AMD').path).toEqual(['UFL', 'LDF', 'LDF·UBL'])
        expect(byId('ADN').path).toEqual(['UFL', 'UBL', 'UBL·FDL'])
    })

    it('executing the inverse case is reported as inverse', () => {
        expect(run('ADM', faceMoves('AMD'), {inverseId: 'AMD'})).toEqual({type: 'inverse'})
        // without knowing the inverse id, the effect alone still says so
        expect(run('ADM', faceMoves('AMD'))).toEqual({type: 'inverse'})
    })

    it('executing the alg of another letter names that case and the letter', () => {
        const d = run('ADM', faceMoves('ADN'), {inverseId: 'AMD'})
        expect(d).toEqual({
            type: 'other_case',
            caseId: 'ADN',
            differingTargets: [{position: 1, expected: 'LDF', actual: 'FDL'}],
        })
    })

    it('any alg of the other case is recognised, not only the first', () => {
        const alg = byId('ADN').algs.length - 1
        const d = run('ADM', faceMoves('ADN', alg))
        expect(d.type).toBe('other_case')
    })

    it('a missing final setup move is reported as almost solved', () => {
        const moves = faceMoves('ADM')
        const last = moves[moves.length - 1]
        expect(run('ADM', moves.slice(0, -1))).toEqual({type: 'almost', missing: [last]})
    })

    it('two missing moves are still found', () => {
        // ADM's first alg ends "... U' R' D R U" in face moves? Whatever it is,
        // dropping the last two (on different faces) leaves two to go.
        const moves = faceMoves('ADM')
        const tail = moves.slice(-2)
        if (tail[0][0] === tail[1][0]) return // same face would merge into one
        const d = run('ADM', moves.slice(0, -2))
        expect(d.type).toBe('almost')
        if (d.type === 'almost') expect(d.missing).toHaveLength(2)
    })

    it('a wrong move after a correct start is reported with where it went wrong', () => {
        const moves = faceMoves('ADM')
        // first three moves right, then the fourth in the wrong direction
        const wrong = moves[3].endsWith("'") ? moves[3][0] : moves[3][0] + "'"
        const executed = [...moves.slice(0, 3), wrong, 'F', 'B2']
        const d = run('ADM', executed)
        expect(d).toEqual({type: 'diverged', algIndex: 0, correctMoves: 3, expected: moves[3], actual: wrong})
    })

    it('noise is not explained', () => {
        const d = run('ADM', ['R', 'U', 'F', 'D2', 'B', 'L', "R'"])
        expect(d.type).toBe('unknown')
        if (d.type === 'unknown') expect(d.piecesOff).toBeGreaterThan(3)
    })

    it('the effect index is built once per case list', () => {
        const a = effectIndex(kpuzzle, cases)
        expect(effectIndex(kpuzzle, cases)).toBe(a)
        expect(a.size).toBe(cases.length)
    })
})

describe('mistake_diagnosis building blocks', () => {
    it('divergence ignores R R vs R2 and needs two matching moves', () => {
        expect(divergence(['R', 'R', 'U', 'F'], ['R2 U D'])).toEqual(
            {algIndex: 0, correctMoves: 2, expected: 'D', actual: 'F'})
        expect(divergence(['R', 'F'], ['R U D'])).toBeNull()
    })

    it('divergence picks the alg followed the longest', () => {
        expect(divergence(['R', 'U', 'F', 'B'], ['R U D', 'R U F L'])?.algIndex).toBe(1)
    })

    it('divergence reports a stop in the middle of an alg', () => {
        expect(divergence(['R', 'U'], ['R U D'])).toEqual(
            {algIndex: 0, correctMoves: 2, expected: 'D', actual: null})
    })

    it('solvingMoves finds nothing beyond two moves', () => {
        const solved = kpuzzle.defaultPattern()
        expect(solvingMoves(solved.applyAlg('R U F'), solved)).toBeNull()
        expect(solvingMoves(solved.applyAlg('R U'), solved)).toEqual(["U'", "R'"])
    })

    it('differingTargets compares the last path segment', () => {
        expect(differingTargets({id: 'a', scrambles: [], path: ['X', 'A·B']},
            {id: 'b', scrambles: [], path: ['X', 'C·B']}))
            .toEqual([{position: 0, expected: 'A', actual: 'C'}])
    })
})
