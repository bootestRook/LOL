import { shrine } from './units/shrines.js'
import { minion } from './units/minions.js'
import { monster } from './units/monsters.js'
import { keg } from './units/keg.js'

export function createUnit(kind, type, team) {
  if (kind === 'minion') return minion(type, team)
  if (kind === 'monster') return monster(type)
  if (kind === 'keg') return keg(team)
  return shrine(kind === 'core', team)
}
