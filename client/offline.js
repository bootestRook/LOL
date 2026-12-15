import { signalBots } from '../server/bots.js'
import { addPlayer, createRoom, finishDraft, roomState, rosterAction, teamOf } from '../server/roster.js'

const stepMs = 50

export function createOfflineGame(receive) {
  let room, player, frame, due, nextSignal
  const update = () => receive({ ...roomState(room, performance.now()), id: player.id })
  function snapshot() {
    const state = room.sim.snapshot(teamOf(player.id))
    // Preserve the scheduled sample time, independent of which render frame
    // crosses the 50 ms boundary (especially at 90/144 Hz).
    state.sampleMs = due - stepMs
    receive({ op: 'state', state })
  }

  function tick(now) {
    if (room.phase === 'draft') {
      if (now >= room.deadline) {
        finishDraft(room)
        nextSignal = 0
        update()
        due = now + stepMs
        // The first snapshot starts the render loop. Queue physics first so
        // each frame draws the step that just became due.
        frame = requestAnimationFrame(tick)
        return snapshot()
      }
    } else {
      // Follow the rendering clock and catch up at most one step after a stalled or hidden tab.
      while (now >= due) {
        due = Math.max(due + stepMs, now)
        room.sim.tick(stepMs / 1000)
        if (room.sim.winner !== null) {
          room.phase = 'end'
          update()
          return snapshot()
        }
        snapshot()
      }
    }
    frame = requestAnimationFrame(tick)
  }

  function handle(msg) {
    if (msg.op === 'create' && !room) {
      room = createRoom('solo')
      player = addPlayer(room, msg.name)
      if (msg.preset === 'duel') rosterAction(room, player, { op: 'bot', id: 7, lane: 2 })
      if (msg.preset === 'fullTeam') rosterAction(room, player, { op: 'fill' })
      return update()
    }
    if (!room) return
    if (msg.op === 'leave') {
      cancelAnimationFrame(frame)
      room = player = null
      return receive({ op: 'left' })
    }
    if (room.phase !== 'game') {
      const error = rosterAction(room, player, msg, performance.now())
      if (error) return receive({ op: 'error', message: error })
      if (msg.op === 'start') frame = requestAnimationFrame(tick)
      return update()
    }
    if (msg.op === 'input') room.sim.input(player.id, msg.input)
    if (msg.op === 'signal' && room.sim.time >= nextSignal) {
      nextSignal = room.sim.time + 0.75
      signalBots(room.sim, teamOf(player.id), msg.kind, msg.x, msg.y)
      receive({ ...msg, id: player.id })
    }
  }

  // A battle can issue new commands while it is being mounted or disposed.
  return (msg) => queueMicrotask(() => handle(msg))
}
