import { describe, it, expect } from 'vitest'
import { puzzles } from 'cubing/puzzles'
import { takenBackTurn } from './taken_back_turn'

const ref = async () => (await puzzles['3x3x3'].kpuzzle()).defaultPattern()

describe('takenBackTurn', () => {
  it('finds a reported turn that the guessed turns undo', async () => {
    // the packet from the user's log: U' reported, state unchanged, U guessed
    expect(takenBackTurn([{ move: "U'", cubeTimestamp: 552944 }, { move: 'U' }], await ref())).toBe("U'")
  })

  it('names the last reported turn when history turns come first', async () => {
    const turns = [{ move: 'R', cubeTimestamp: 1 }, { move: "U'", cubeTimestamp: 2 }, { move: 'U' }, { move: "R'" }]
    expect(takenBackTurn(turns, await ref())).toBe("U'")
  })

  it('ignores packets without guessed turns', async () => {
    expect(takenBackTurn([{ move: 'U', cubeTimestamp: 1 }, { move: "U'", cubeTimestamp: 2 }], await ref())).toBeNull()
  })

  it('ignores guessed turns alone (a lost packet recovered from a fresh state)', async () => {
    expect(takenBackTurn([{ move: 'B' }], await ref())).toBeNull()
  })

  it('ignores guessed turns that complete the reported one instead of undoing it', async () => {
    // seen in the same log: B reported, B' U' B guessed -> net U' B, a real change
    const turns = [{ move: 'B', cubeTimestamp: 1 }, { move: "B'" }, { move: "U'" }, { move: 'B' }]
    expect(takenBackTurn(turns, await ref())).toBeNull()
  })

  it('ignores a duplicate that the guess cancels but leaves a real turn', async () => {
    // also in the log: U' from history and live with the same timestamp, U guessed -> net U'
    const turns = [{ move: "U'", cubeTimestamp: 7 }, { move: "U'", cubeTimestamp: 7 }, { move: 'U' }]
    expect(takenBackTurn(turns, await ref())).toBeNull()
  })
})
