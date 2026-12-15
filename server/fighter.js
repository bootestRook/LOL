import { heroes, canLearn, defaultSpells, upgrades } from '../shared/data.js'
import { xpFor } from './experience.js'
import { learnKeg } from './lanterns.js'
import { initTide } from './tide.js'
import { resetStars } from './stars.js'
import { resetKite, syncKiteButtons } from './kite.js'
import * as vision from './items/vision.js'

export const freshInput = () => ({ x: 0, y: 0, attack: false, priority: 'hero', casts: new Map() })

// Get a complete basic kit early, then prioritise each role's most useful skills.
const learnOrder = [
  [1, 0, 3],
  [0, 3, 1],
  [0, 1, 3],
  [0, 3, 1],
  [0, 1, 3],
  [0, 1, 3],
  [0, 1, 3],
  [0, 1, 3],
  [0, 3, 1], // 绫鸢
  [3, 0, 1], // 绛离
]
// After unlocking all three basics, prioritise the spell that does the job
// of this lane. Internal slots are Q=0, E=1, R=2, W=3.
const priorityOrder = [
  [2, 0, 1, 3], // 霁锋: engage, then shield between swings
  [2, 0, 3, 1], // 绯羽: poke and zone
  [2, 0, 1, 3], // 望舒: waveclear and single-target control
  [2, 3, 1, 0], // 玄岳: clear waves/camps, then protect
  [2, 1, 3, 0], // 青萝: heal, then shield
  [2, 0, 1, 3], // 烛霄: farm, then link more lanterns
  [2, 0, 3, 1], // 沧律: chase and sustain
  [2, 0, 3, 1], // 夜衡: engage, then punish crossing the rim
  [2, 0, 3, 1], // 绫鸢: crossing lines, then sustain
  [2, 3, 1, 0], // 绛离
]
const tankSupport = [2, 1, 3, 0]
const midSupport = [2, 0, 1, 3]

export function learn(h, index) {
  if (!canLearn(h, index)) return
  h.ranks[index]++
  if (h.type === 5 && index === 1) learnKeg(h)
  if (h.type === 8 && index === 2) {
    h.swaps++
    syncKiteButtons(h)
  }
  h.points--
}

export function train(h) {
  while (h.autoLearn && h.points) {
    const first = learnOrder[h.type].find((i) => !h.ranks[i])
    const priority = h.type === 3 && h.lane === 4 ? tankSupport :
      h.type === 4 && h.lane === 2 ? midSupport : priorityOrder[h.type]
    const index = first ?? priority.find((i) => canLearn(h, i))
    if (index === undefined) break
    learn(h, index)
  }
}

// Seats and playable disguises start with independent skill, combat and input state.
export function fighter(id, seat) {
  const { name, hero: type, bot, lane = id % 5, difficulty = 1, spells = defaultSpells } = seat
  const def = heroes[type]
  const h = {
    team: Math.floor(id / 5),
    kind: 'hero',
    type,
    name,
    bot,
    dummy: seat.dummy,
    lane,
    difficulty,
    spells,
    auto: bot && !seat.dummy,
    autoLearn: bot && !seat.dummy,
    _humanAuto: false,
    _humanLearn: false,
    _input: freshInput(),
    _castLock: 0,
    _swing: null,
    _life: 0,
    hp: def.hp,
    mana: def.mana,
    maxMana: def.mana,
    _haste: 0,
    _hasteTime: 0,
    range: def.range,
    r: 0.6,
    level: 1,
    xp: 0,
    nextXp: xpFor(1),
    gold: 500,
    cs: 0,
    items: [],
    stacks: [],
    gear: {},
    gearCd: {},
    _undo: [],
    now: 0,
    fightLast: -100,
    fightStart: -100,
    untargetable: 0,
    cd: [0, 0, 0, 0, 0, 0],
    ...vision.trinketState(id),
    ranks: [0, 0, 0, 0],
    points: 1,
    recall: 0,
    respawn: 0,
    buffs: {},
    k: 0,
    d: 0,
    a: 0,
    _streak: 0,
    _multiKill: 0,
    _lastKill: 0,
    _hitBy: new Map(),
    _combat: -10,
  }
  if (type === 9) Object.assign(h, {
    shards: 0, _nextShard: 10, backlash: 0, puppetId: null, maskTarget: null, _dollCd: [0, 0, 0, 0, 0, 0],
  })
  if (type === 5) Object.assign(h, {
    charges: 0, recharge: 0, burnCd: 0, silver: 0, upgrades: upgrades.map(() => false),
  })
  if (type === 6) initTide(h)
  if (type === 7) resetStars(h)
  if (type === 8) resetKite(h)
  return h
}
