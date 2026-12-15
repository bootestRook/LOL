import { items, salePrice } from '../shared/data.js'
import { canSell, isElixir, quote, stackLimit, upgradedBoots } from '../shared/shop.js'
import { drinkElixir } from './items/consumables.js'

// Undo restores the actual slots and their charges. Reverse only the gold
// transfer so that passive income earned between transactions is preserved.
function transact(h, gold, elixir = false) {
  h._undo.push({
    items: h.items.slice(),
    stacks: h.stacks.slice(),
    progression: structuredClone(h.gear.progression),
    gold,
    elixir,
  })
  h.gold += gold
}

export function undoItem(h) {
  const last = h._undo.at(-1)
  if (h.canShop === false || !last || h.gold < last.gold) return false
  h._undo.pop()
  h.gold -= last.gold
  h.items = last.items
  h.stacks = last.stacks
  h.gear.progression = last.progression
  if (last.elixir) delete h.buffs.elixirBuy
  return true
}

function remove(h, slot) {
  h.items.splice(slot, 1)
  h.stacks.splice(slot, 1)
}

export function buyItem(h, id) {
  const { price, consumed, reason } = quote(h, id)
  if (reason || items[id].trinket) return false
  if (isElixir(id) && h.items.length === 6) {
    if (!drinkElixir(h, id)) return false
    h.gold -= price
    h.buffs.elixirBuy = 5
    h._undo.length = 0
    return true
  }
  transact(h, -price, isElixir(id))
  if (isElixir(id)) h.buffs.elixirBuy = 5
  equip(h, id, consumed)
  return true
}

function equip(h, id, consumed) {
  const existing = h.items.indexOf(id)
  if (stackLimit[id] && existing >= 0) {
    h.stacks[existing]++
    return
  }
  // Keep upgraded equipment on the first ingredient's hotkey.
  const slot = consumed.length ? Math.min(...consumed) : h.items.length
  for (const i of consumed.sort((a, b) => b - a)) remove(h, i)
  if (id === 2420 && h.brokenArmguard) id = 2421
  if (h.bootsUnlocked && upgradedBoots[id]) id = upgradedBoots[id]
  h.items.splice(slot, 0, id)
  h.stacks.splice(slot, 0, id === 2031 ? 2 : items[id].from.includes(3867) ? 4 : 1)
}

// Compare only the missing branches of this recipe. Requote after each step:
// a combine may free a slot, and two branches may need the same ingredient.
export function buyComponents(h, id) {
  const seen = new Set()
  let best = h
  function visit(bag) {
    const key = bag.items.slice().sort().join()
    if (seen.has(key)) return
    seen.add(key)
    const missing = new Set()
    if (quote(bag, id, missing).reason !== '金币不足') return
    // Put as much gold toward the target as possible, using fewer slots on ties.
    if (bag.gold < best.gold || (bag.gold === best.gold && bag.items.length < best.items.length)) best = bag
    for (const part of missing) {
      const { price, consumed, reason } = quote(bag, part)
      if (reason) continue
      const next = { ...bag, items: bag.items.slice(), stacks: bag.stacks.slice(), gold: bag.gold - price }
      equip(next, part, consumed)
      visit(next)
    }
  }
  visit(h)
  if (best === h) return []
  // Emit only parts that remain in the bag, not intermediate purchases.
  const bought = best.items.slice()
  for (const owned of h.items) {
    const slot = bought.indexOf(owned)
    if (slot >= 0) bought.splice(slot, 1)
  }
  transact(h, best.gold - h.gold)
  h.items = best.items
  h.stacks = best.stacks
  return bought
}

export function sellItem(h, id) {
  const slot = h.items.indexOf(id)
  if (h.canShop === false || slot < 0 || !canSell(id)) return false
  transact(h, salePrice(id))
  if (stackLimit[id] && h.stacks[slot] > 1) h.stacks[slot]--
  else remove(h, slot)
  return true
}
