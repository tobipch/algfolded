import { describe, it, expect } from 'vitest'
import { puzzles } from 'cubing/puzzles'
import { createCubeTracker, type TrackerEvent } from '@/helpers/cube_tracker'
import { takenBackTurn, type LibTurn } from '@/helpers/taken_back_turn'
// @ts-ignore -- plain JS helper
import { buildMoveRemap } from '@/helpers/scramble_utils'

// Replays every cube log in fixtures/cubelogs/ through the tracking core and
// compares what it makes of it with the stored snapshot. A log is what the
// app's cube log bar downloads (`cubelog` in the URL, see cube_log.ts), so a
// session from a user's cube becomes a regression test by dropping the file
// into that folder and running `npx vitest run -u src/test/cubelog_replay.test.ts`
// once. Review the new snapshot before committing it: it is what the tracker
// is expected to make of that session from then on.

interface LogEvent { at: number, k: string, [field: string]: any }
interface CubeLogDump { format: string, meta: Record<string, any>, events: LogEvent[] }

const fixtures = import.meta.glob('./fixtures/cubelogs/*.json', { eager: true, import: 'default' }) as
  Record<string, CubeLogDump>

/** One line per tracker event, readable in the snapshot. */
const line = (e: TrackerEvent): string => {
  switch (e.type) {
    case 'turn': return `turn ${e.raw} ${e.from} > ${e.to}${e.tag ? ' [' + e.tag + ']' : ''}`
    case 'armed': return `armed ${e.how} ${e.phase}${e.carried ? ' carried=' + e.carried : ''}`
    case 'firstMove': return `firstMove ${e.move}`
    case 'solved': return `solved${e.combined ? ' combined' : ''} moves=${e.moves.join(' ')}`
    case 'far': return `far off=${e.off}`
    case 'doubt': return `doubt ${e.raw}`
    case 'doubtSolved': return `doubtSolved ${e.turn}`
    default: return e.type
  }
}

/**
 * Drive a tracker the way the store did when the log was written: arms,
 * re-arms, pauses and turns as logged, and the packets of a btcube-web cube
 * (lib turns closed by a state) checked for a turn the cube took back.
 */
const replayCubeLog = async (log: CubeLogDump): Promise<string[]> => {
  const kpuzzle = await puzzles['3x3x3'].kpuzzle()
  const remap = buildMoveRemap(log.meta.cubeOrientation ?? '')
  let clock = 0
  let letterPair = !!log.meta.letterPairMode
  const out: string[] = []
  const tracker = createCubeTracker({
    letterPair: () => letterPair,
    remap: () => remap,
    now: () => clock,
    wall: () => clock,
    onEvent: (e) => out.push(line(e)),
  })
  let skip = 0          // logged turns that were replays of the carry
  let packet: LibTurn[] = []
  for (const ev of log.events) {
    clock = ev.at
    tracker.tick(clock)
    switch (ev.k) {
      case 'arm':
        letterPair = !!ev.letterPair
        tracker.prepare(ev.scramble, ev.next ?? null)
        tracker.arm(kpuzzle)
        skip = ev.carried ?? 0
        break
      case 'rearm': tracker.rearm(kpuzzle); break
      case 'untrack': tracker.reset(); break
      case 'pause': tracker.pause(); break
      case 'resume': tracker.resume(); break
      case 'move':
        if (skip > 0) { skip--; break }
        tracker.turn(ev.raw, ev.ct ?? null)
        break
      case 'lib':
        packet.push({ move: ev.move, cubeTimestamp: ev.src === 'guessed' ? null : (ev.ct ?? 0) })
        break
      case 'state': {
        const turns = packet
        packet = []
        if (tracker.state.paused) break
        const taken = takenBackTurn(turns, tracker.solved ?? kpuzzle.defaultPattern())
        if (taken) tracker.doubtTurn(taken)
        break
      }
    }
  }
  return out
}

describe('cube log replay', () => {
  const names = Object.keys(fixtures).sort()

  it('has fixtures to replay', () => {
    expect(names.length).toBeGreaterThanOrEqual(3)
  })

  it.each(names)('%s', async (name) => {
    const log = fixtures[name]
    expect(log.format).toBe('algfolded-cubelog/1')
    expect(await replayCubeLog(log)).toMatchSnapshot()
  })
})
